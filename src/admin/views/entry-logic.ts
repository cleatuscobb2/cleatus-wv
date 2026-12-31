/**
 * The entry editor's own sums and words, with no page in them (EntryEditor.tsx is the page):
 * web addresses, photo numbering, where a photo line goes, what a save says afterwards, and the
 * lines of the review. Moved out of the old page script as they stood, so they can be tested.
 */
import type { Change } from './editor/diff.ts';
import type { Place } from './editor/where.ts';
import type { Via } from '../../data/ways.ts';
import { ATTR, mediaIn, type MediaLine } from '../../lib/entry-media.ts';

/** The two choices in the trip list that are not trips. */
export const NEW_TRIP = '__new';
export const PICTURE = '__picture';
/** Where the note about a save waits while the browser moves from /admin/new to the new entry's editor. */
export const FLASH = 'ee-flash';

/** A trip started with its first entry. Kept on the page until Publish, then committed with the entry. */
export interface NewTrip { id: string; title: string; shortTitle: string; dateStart: string; dateEnd: string; countries: string[]; summary: string }

/** A title as it is saved: one space between words, none at the ends. */
export const titleOf = (raw: string) => raw.replace(/\s+/g, ' ').trim();

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

/** A web address not yet used in this trip. */
export function uniqueSlug(base: string, taken: readonly string[]): string {
  const used = new Set(taken);
  let s = base || 'entry';
  for (let n = 2; used.has(s); n++) s = `${base}-${n}`;
  return s;
}

/** What is wrong with a new entry's web address, or null. */
export function slugProblem(slug: string, taken: readonly string[]): string | null {
  if (!slug) return 'Give it a title (or a web address).';
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) return 'The web address can only use a–z, 0–9 and single hyphens.';
  if (taken.includes(slug)) return 'That web address is already used in this trip.';
  return null;
}

/** The browser's copy of the server's rule (../trip-new.ts); the test holds the two together. */
export const tripSlugOf = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');

/** A trip web address nobody has used. */
export function newTripId(title: string, tripIds: readonly string[]): string {
  const base = tripSlugOf(title) || 'trip';
  const taken = new Set(tripIds);
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** What is missing from the "New trip" form, or null. `title` and `shortTitle` are already tidied. */
export function newTripProblem(t: { title: string; shortTitle: string; start: string; end: string; countries: readonly string[] }): string | null {
  return !t.title ? 'Give the trip a title.'
    : t.shortTitle.length > 40 ? 'That title is long for menus — give it a short name (40 characters at most).'
    : !t.start ? 'When does it start?'
    : t.end && t.end < t.start ? 'It ends before it starts.'
    : !t.countries.length ? 'Add at least one country.'
    : null;
}

/** The "How it felt" boxes as numbers: only the ones that are rated, in the meters' own order. */
export function metersOf(values: Readonly<Record<string, string>>, order: readonly string[]): Record<string, number> {
  return Object.fromEntries(order.filter((m) => (values[m] ?? '') !== '').map((m) => [m, Number(values[m])]));
}

/** Next free two-digit number in this entry's folder. */
export function nextNumber(existing: readonly string[], body: string, stagedSrcs: readonly string[]): number {
  const used = [
    ...existing,
    ...[...body.matchAll(/\/(\d{2,3})-[^/"]+\.(?:jpe?g|png|gif|webp)"/gi)].map((m) => `${m[1]}-`),
    ...stagedSrcs.map((s) => s.split('/').pop()!),
  ].map((n) => parseInt(n, 10)).filter((n) => !Number.isNaN(n));
  return Math.max(0, ...used) + 1;
}

/**
 * A place in the text as it is being written: where photos and videos go, chosen when they were.
 * A video can be minutes on its way and nobody stops writing for it, so the place is carried
 * along with every change (`followSpot`) until something goes in there (`putIn`).
 */
export interface Spot {
  at: number;
  /** The text `at` is a place in. */
  text: string;
  /** Whether it was the end of a line with words on it: a sentence that might be carried on with. */
  ending: boolean;
}

/** What is on the line before a place, and after it. */
const lineBefore = (text: string, at: number) => /[^\n]*$/.exec(text.slice(0, at))![0];
const restOfLine = (text: string, at: number) => /^[^\n]*/.exec(text.slice(at))![0];

export const spotAt = (text: string, at: number): Spot =>
  ({ at, text, ending: !!lineBefore(text, at).trim() && !restOfLine(text, at).trim() });

/**
 * The same place once the text has changed, in one spot as typing does. Words typed at the place
 * itself come after it. `cursor` is where the cursor is now, just after what was typed: with the
 * same letters on both sides (a new line beside a blank one) only that says which of them is new.
 */
export function followSpot(spot: Spot, text: string, cursor?: number): Spot {
  const was = spot.text;
  if (text === was) return spot;
  const most = Math.min(was.length, text.length);
  let head = 0;
  while (head < most && was[head] === text[head]) head++;
  let tail = 0;
  while (tail < most && was[was.length - 1 - tail] === text[text.length - 1 - tail]) tail++;
  if (head + tail > most) {
    tail = Math.min(tail, Math.max(most - head, cursor == null ? 0 : text.length - cursor));
    head = most - tail;
  }
  const at = spot.at <= head ? spot.at : spot.at >= was.length - tail ? spot.at + text.length - was.length : text.length - tail;
  // With the words before it gone, there is no sentence left there to finish.
  return { at, text, ending: spot.ending && !!lineBefore(text, at).trim() };
}

/** The same place once the entry's address, and so the photo paths in its text, have changed (`retarget`). */
export const retargetSpot = (spot: Spot, from: string, to: string): Spot =>
  ({ ...spot, at: retarget(spot.text.slice(0, spot.at), from, to).length, text: retarget(spot.text, from, to) });

/** Where something for a spot goes. A sentence that was carried on with is finished first, and a photo's own line is never cut. */
function landing({ at, text, ending }: Spot): number {
  const inside = mediaIn(text).find((m) => m.start < at && at < m.end);
  const clear = inside ? inside.end : at;
  return ending || inside ? clear + restOfLine(text, clear).length : clear;
}

/** A change to a text box: `put` in place of what is between `from` and `to`, then the cursor from `start` to `end`. */
export interface Put { from: number; to: number; put: string; start: number; end: number; spot: Spot }

/**
 * Puts a photo's or a video's line in at its spot, as a paragraph of its own. The cursor goes just
 * after it if it was there, and stays with its words if it was anywhere else. Somebody `typing`
 * there just now keeps every letter and space, and goes on where they were.
 */
export function putIn(spot: Spot, line: string, cursor: { start: number; end: number }, typing: boolean): Put {
  const v = spot.text;
  const at = landing(spot);
  const to = v.length - v.slice(at).trimStart().length;
  let from = v.slice(0, at).trimEnd().length;
  const here = cursor.start >= from && cursor.end <= to;
  // At the end of a line: the photo goes under it. At the start of one: above it. On an empty one: above, and they keep a line of their own.
  const sentence = here && typing && !!lineBefore(v, cursor.end).trim();
  const startOfLine = here && typing && !sentence && !!restOfLine(v, cursor.end).trim();
  const newLine = here && typing && !sentence && !startOfLine;
  if (sentence) from = cursor.end;

  const put = `${from ? '\n\n' : ''}${line}${newLine ? '\n\n' : ''}${to < v.length ? '\n\n' : newLine ? '' : '\n'}`;
  const after = from + (from ? 2 : 0) + line.length;
  const moved = (p: number) => (p <= from ? p : p >= to ? p + put.length - (to - from) : after);
  let [start, end] = sentence ? [cursor.start, cursor.end] : newLine ? [after + 2, after + 2] : startOfLine ? [moved(to), moved(to)] : here ? [after, after] : [moved(cursor.start), moved(cursor.end)];
  // Words selected on both sides of it: let go of, or the next key would take the new line away with them.
  if (start < after && end > from && !sentence) start = end;
  return { from, to, put, start, end, spot: spotAt(v.slice(0, from) + put + v.slice(to), after) };
}

/** A place held for files on their way: those chosen together share one, and follow one another there. */
export interface Held {
  spot: Spot;
  /** The text as it stood when they were chosen, with only what has arrived since: anything more has been written meanwhile. */
  text: string;
}
export const holdAt = (text: string, at: number): Held => ({ spot: spotAt(text, at), text });

/**
 * A photo or video for `place` is up: where its line goes in the text box (`putIn`), with every
 * place still held, in the order they were chosen, moved along. A file with no place goes in last.
 */
export function arrive(places: Held[], place: Held | undefined, line: string, box: { text: string; start: number; end: number; focused: boolean }): Put {
  const next = putIn(place?.spot ?? spotAt(box.text, box.text.length), line, box, box.focused && !!place && place.text !== box.text);
  const text = next.spot.text;
  const turn = place ? places.indexOf(place) : places.length;
  places.forEach((p, i) => {
    // One chosen later for the same gap comes after this one.
    const after = i > turn && p.spot.at >= next.from && p.spot.at <= next.to;
    p.spot = p === place || after ? next.spot : followSpot(p.spot, text);
    if (p.text === box.text) p.text = text;
  });
  return next;
}

/* ---- photo sizes ------------------------------------------------------------------------- */

/** How large a photo is on the page. "Full" is as wide as the text, and what a line with no size gets. */
export type PhotoSize = 'small' | 'medium' | 'full';
export const PHOTO_SIZES: readonly { value: PhotoSize; label: string }[] = [
  { value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'full', label: 'Full' },
];

export interface PhotoInText extends MediaLine { size: PhotoSize }

/** The photos a text holds, in order, and the videos, which are shown by their stills and sized the same way. */
export const photosIn = (body: string): PhotoInText[] =>
  mediaIn(body).map((m) => ({ ...m, size: m.size === 'small' || m.size === 'medium' ? m.size : 'full' }));

/** This entry's own videos that were in its text and no longer are: a save deletes them. `prefix` is where the entry's photos are. */
export function videosTakenOut(was: string, now: string, prefix: string): string[] {
  const videos = (body: string) => mediaIn(body).filter((m) => m.kind === 'Video').map((m) => m.src);
  const kept = new Set(videos(now));
  return [...new Set(videos(was))].filter((src) => src.startsWith(prefix) && !kept.has(src));
}

const sizeAttr = (size: PhotoSize) => (size === 'full' ? '' : ` size="${size}"`);

/** The line a new photo goes in as, or a new video (`src` is then its still). */
export const photoLine = (src: string, size: PhotoSize, kind: MediaLine['kind'] = 'Photo') => `<${kind} src="${src}" caption=""${sizeAttr(size)} />`;

/** The text with its nth photo (from 0) at another size, and everything else as it was. */
export function resize(body: string, n: number, size: PhotoSize): string {
  const photo = photosIn(body)[n];
  if (!photo || photo.size === size) return body;
  const tag = body.slice(photo.start, photo.end)
    .replace(ATTR, (attr, name: string) => (name === 'size' ? '' : attr))
    .replace(/\s*\/?>$/, (close) => sizeAttr(size) + close);
  return body.slice(0, photo.start) + tag + body.slice(photo.end);
}

/** Photo paths follow the entry: when its address changes, so do the `src="…"` in its text. */
export const retarget = (body: string, from: string, to: string) => body.split(`src="${from}`).join(`src="${to}`);

/** What the server says of a save. */
export interface Saved {
  commit?: string;
  href?: string;
  versions?: Record<string, string>;
  positionsLeftOff?: number;
  positionsLeftOffWhy?: string;
}

/** What to say after a save went through. */
export function savedNote(out: Saved, draft: boolean, hosted: boolean): string {
  return !out.commit
    ? 'Nothing needed saving.'
    : draft
      ? `Saved as a draft (${out.commit}). It isn't on the site until you untick Draft.`
      : hosted
        ? `Published as ${out.commit}. The live site updates in a minute or two.`
        : `Saved on this laptop as ${out.commit}. Publish from the Tags page.`;
}

/** Added to it when photographs' positions were left off the map, with why. */
export function keptNote(out: Saved): string {
  return out.positionsLeftOff
    ? ` ${out.positionsLeftOff === 1 ? 'One photo\'s position was' : `${out.positionsLeftOff} photos' positions were`} left off the map: ${out.positionsLeftOffWhy === 'config' ? 'the HOME_ZONES setting can\'t be read, so nothing could be checked against it' : 'outside this trip\'s countries, or too close to home'}.`
    : '';
}

/** Why nothing was saved, when the server found something in the way. */
export function conflictNote(isNew: boolean, withNewTrip: boolean): string {
  return isNew
    ? (withNewTrip
        ? 'Nothing was saved: someone has just started a trip at that web address. Choose New trip… again and change its title.'
        : 'Nothing was saved: an entry with that web address — or one of those photo names — already exists. Change the web address and try again.')
    : 'Nothing was saved: someone else changed this entry since the page loaded. Copy your text somewhere safe, reload the page, and make your changes again.';
}

/** "<ms>|<href>|<note>": what a new entry's save leaves for the page it moves to. */
export const flashFor = (now: number, href: string, note: string) => `${now}|${href}|${note}`;

/**
 * What to do with a flash on load. It is kept briefly rather than read once: under `astro dev`
 * the page reloads itself just after a save, sometimes before the move to the new entry's
 * editor happens, landing back on a blank "new" form. So a fresh one on /admin/new forwards;
 * anywhere else it is shown, and rewritten (`keep`) so a fresh "New entry" right after stays put.
 */
export function readFlash(raw: string | null, now: number, isNew: boolean):
  | { kind: 'forward'; href: string }
  | { kind: 'note'; note: string; keep: string }
  | { kind: 'stale' } {
  const [at, href, ...rest] = (raw ?? '').split('|');
  if (!(at && now - Number(at) < 15_000)) return { kind: 'stale' };
  if (isNew && href?.startsWith('/admin/entry/')) return { kind: 'forward', href };
  return { kind: 'note', note: rest.join('|'), keep: `${at}||${rest.join('|')}` };
}

/** Everything the review needs to say what changed, other than the text itself. */
export interface ReviewFacts {
  isNew: boolean;
  title: string;
  origTitle: string;
  trip: string;
  slug: string;
  /** The new trip, when the entry is going into it. */
  newTrip: NewTrip | null;
  countryName(code: string): string;
  tags: readonly string[];
  cried: boolean;
  origTags: readonly string[];
  origCried: boolean;
  /** A tag as the page shows it: its picture and its name. */
  tagLabel(tag: string): string;
  meters: Readonly<Record<string, number>>;
  origMeters: Readonly<Record<string, number>>;
  meterOrder: readonly string[];
  meterLabel(meter: string): string;
  place: Place | null;
  origPlace: Place | null;
  /** How they got there; '' where it isn't said. */
  way: string;
  origWay: string;
  /** The stops on the way there, in order. */
  via: readonly Via[];
  origVia: readonly Via[];
  wayLabel(way: string): string;
  draft: boolean;
  origDraft: boolean;
  /** New photographs and videos that are in the text: the browser's copy of each, and whether it has a position for the map. */
  photos: readonly { url: string; placed: boolean; video?: boolean }[];
  /** How many of the entry's own videos are no longer in its text. */
  videosOut: number;
  /** How many videos are prepared but didn't upload, and wait for "Try again". */
  videosWaiting: number;
}

/** What a stop on the way still needs before it can be drawn, or null. One with nothing in it yet is no stop. */
export function stopTrouble(stops: readonly { name: string; placed: boolean; by: string }[]): string | null {
  const i = stops.findIndex((s) => (s.name ? !s.placed : s.placed || s.by));
  if (i < 0) return null;
  return stops[i].name ? `Find ${stops[i].name} on the map, or remove that stop` : `Give stop ${i + 1} a name, or remove it`;
}

/** The review's lines, in the order the old page gave them. */
export function reviewChanges(f: ReviewFacts): Change[] {
  const out: Change[] = [];
  if (f.isNew) out.push({ label: 'New', now: f.title, after: `at /${f.trip}/${f.slug}/` });
  else if (f.title !== f.origTitle) out.push({ label: 'Title', was: f.origTitle, now: f.title });

  const t = f.newTrip;
  if (t) {
    out.push({
      label: 'New trip', now: t.title, after: `at /${t.id}/`,
      facts: [
        `${t.dateStart}${t.dateEnd !== t.dateStart ? ` → ${t.dateEnd}` : ''}`,
        t.countries.map(f.countryName).join(', '),
        ...(t.summary ? [] : ['summary to write later']),
      ],
    });
  }

  const tagsChanged = f.tags.join() !== f.origTags.join() || f.cried !== f.origCried;
  if (f.isNew || tagsChanged) {
    const shown = (tags: readonly string[], cried: boolean) => [...tags.map(f.tagLabel), ...(cried ? ['Beth cried'] : [])].join(', ') || 'none';
    const now = shown(f.tags, f.cried);
    out.push(f.isNew ? { label: 'Tags', plain: now } : { label: 'Tags', was: shown(f.origTags, f.origCried), now });
  }

  const feel = (m: Readonly<Record<string, number>>) =>
    f.meterOrder.filter((k) => m[k] != null).map((k) => `${f.meterLabel(k)} ${m[k]}`).join(', ') || 'not rated';
  if (JSON.stringify(f.meters) !== JSON.stringify(f.origMeters)) {
    out.push({ label: 'How it felt', ...(f.isNew ? {} : { was: feel(f.origMeters) }), now: feel(f.meters) });
  }

  if (JSON.stringify(f.place) !== JSON.stringify(f.origPlace)) {
    const where = (l: Place | null) => (l ? `${l.name}${l.lat != null ? ' (on the map)' : ''}` : 'nowhere');
    out.push({ label: 'Where', ...(f.isNew ? {} : { was: where(f.origPlace) }), now: where(f.place) });
  }

  if (f.way !== f.origWay || JSON.stringify(f.via) !== JSON.stringify(f.origVia)) {
    // A leg at a time: "✈️ Plane to Doha, 🚗 Car to here".
    const leg = (w: string, to: string) => (w ? `${f.wayLabel(w)} to ${to}` : `to ${to}`);
    const by = (w: string, via: readonly Via[]) =>
      (via.length ? [...via.map((v) => leg(v.by ?? '', v.name)), leg(w, 'here')].join(', ') : w ? f.wayLabel(w) : 'not said');
    const [was, now] = [by(f.origWay, f.origVia), by(f.way, f.via)];
    out.push(was === now ? { label: 'How you got here', plain: `${now} (a stop moved on the map)` }
      : { label: 'How you got here', ...(f.isNew ? {} : { was }), now });
  }

  if (f.draft !== f.origDraft || f.isNew) {
    out.push(f.draft ? { label: 'Status', plain: 'Draft — kept off the site' } : { label: 'Status', now: 'Published on the site' });
  }

  const stills = f.photos.filter((p) => !p.video);
  const videos = f.photos.filter((p) => p.video);
  if (stills.length) {
    const k = stills.filter((p) => p.placed).length;
    out.push({
      label: 'Photos', now: `${stills.length} new`,
      ...(k ? { facts: [`${k} with a position for the map`] } : {}),
      thumbs: stills.map((p) => p.url),
    });
  }
  if (videos.length) out.push({ label: 'Video', now: `${videos.length} new`, thumbs: videos.map((p) => p.url) });
  if (f.videosOut) out.push({ label: 'Video', plain: `${f.videosOut} taken out, and deleted from the site` });
  if (f.videosWaiting) out.push({ label: 'Not included', plain: `${f.videosWaiting} ${f.videosWaiting === 1 ? 'video that hasn’t' : 'videos that haven’t'} uploaded` });
  return out;
}
