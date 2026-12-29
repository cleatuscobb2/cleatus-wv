/**
 * The entry editor's own sums and words, with no page in them (EntryEditor.tsx is the page):
 * web addresses, photo numbering, where a photo line goes, what a save says afterwards, and the
 * lines of the review. Moved out of the old page script as they stood, so they can be tested.
 */
import type { Change } from './editor/diff.ts';
import type { Place } from './editor/where.ts';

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

/** Puts `text` into `v` at `at` as its own paragraph. Gives the new text and where the cursor goes: just after what went in. */
export function insertAt(v: string, at: number, text: string): { value: string; caret: number } {
  const before = v.slice(0, at).replace(/\s*$/, '');
  const after = v.slice(at).replace(/^\s*/, '');
  return {
    value: `${before}${before ? '\n\n' : ''}${text}${after ? `\n\n${after}` : '\n'}`,
    caret: (before ? before.length + 2 : 0) + text.length,
  };
}

/* ---- photo sizes ------------------------------------------------------------------------- */

/** How large a photo is on the page. "Full" is as wide as the text, and what a line with no size gets. */
export type PhotoSize = 'small' | 'medium' | 'full';
export const PHOTO_SIZES: readonly { value: PhotoSize; label: string }[] = [
  { value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'full', label: 'Full' },
];

export interface PhotoInText { src: string; caption: string; size: PhotoSize; start: number; end: number }

// Quotes close on their own line, so one left open while typing can't run on into the next photo.
const PHOTO_TAG = /<Photo(?=[\s/>])(?:"[^"\n]*"|'[^'\n]*'|[^"'<>])*>/g;
const ATTR = /\s+([a-zA-Z]+)\s*=\s*("[^"\n]*"|'[^'\n]*')/g;

/** The photos a text holds, in order. */
export function photosIn(body: string): PhotoInText[] {
  return [...body.matchAll(PHOTO_TAG)].map((m) => {
    const said = Object.fromEntries([...m[0].matchAll(ATTR)].map(([, name, value]) => [name, value.slice(1, -1)]));
    return {
      src: said.src ?? '', caption: said.caption ?? '', size: said.size === 'small' || said.size === 'medium' ? said.size : 'full',
      start: m.index, end: m.index + m[0].length,
    };
  });
}

const sizeAttr = (size: PhotoSize) => (size === 'full' ? '' : ` size="${size}"`);

/** The line a new photo goes in as. */
export const photoLine = (src: string, size: PhotoSize) => `<Photo src="${src}" caption=""${sizeAttr(size)} />`;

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
  wayLabel(way: string): string;
  draft: boolean;
  origDraft: boolean;
  /** New photographs that are in the text: the browser's copy of each, and whether it has a position for the map. */
  photos: readonly { url: string; placed: boolean }[];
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

  if (f.way !== f.origWay) {
    const by = (w: string) => (w ? f.wayLabel(w) : 'not said');
    out.push({ label: 'How you got here', ...(f.isNew ? {} : { was: by(f.origWay) }), now: by(f.way) });
  }

  if (f.draft !== f.origDraft || f.isNew) {
    out.push(f.draft ? { label: 'Status', plain: 'Draft — kept off the site' } : { label: 'Status', now: 'Published on the site' });
  }

  if (f.photos.length) {
    const k = f.photos.filter((p) => p.placed).length;
    out.push({
      label: 'Photos', now: `${f.photos.length} new`,
      ...(k ? { facts: [`${k} with a position for the map`] } : {}),
      thumbs: f.photos.map((p) => p.url),
    });
  }
  return out;
}
