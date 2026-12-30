/**
 * What the reel editor works out, away from how it is drawn: the reel a trip starts with, what a
 * change makes of the plan, and what stands in the way of a save, in words. Pure, so it is tested.
 * What a plan is, and what the site takes, is ../../reel.ts.
 */
import {
  JOINS, LIMITS, LOOKS, SHAPES, readPlan, reelSecs, timeline,
  type Join, type Look, type ReelMedia, type ReelPlan, type Shape, type Shot,
} from '../../reel.ts';
import type { Change } from '../editor/diff.ts';

/** How many shots a suggestion has, when the trip has the photos for it. */
export const SHOTS = 10;
/** The filter a new reel starts with: the one on the sample Andy picked. */
const FIRST_LOOK: Look = 'warm-film';
/** The joins a suggestion takes turns with. A plain cut is there to be chosen, not suggested. */
const TURNS: readonly Join[] = ['melt', 'whip', 'zoom'];
/** About how long a suggested reel is, and how long its first and last shots stand: they carry the title. */
const ABOUT = 20;
const ENDS = 2.5;

/* ---- words -------------------------------------------------------------------------------- */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** 2018-09-05 as "5 Sep 2018"; empty when it isn't a day. Written here because browsers don't agree on "Sep". */
export function dayWords(day: string): string {
  const [, y, m, d] = day.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? [];
  return y && MONTHS[Number(m) - 1] ? `${Number(d)} ${MONTHS[Number(m) - 1]} ${y}` : '';
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
/** Marks that are never taken in a reel's words (reel.ts refuses them). */
const STRAY = /[\u0000-\u001f\u007f<>]/;

/** Words brought down to what fits: whole parts between commas when there are any, whole words otherwise. */
function shorten(text: string, most: number): string {
  const clean = oneLine(text.replace(new RegExp(STRAY, 'g'), ' '));
  if (clean.length <= most) return clean;
  const cut = (by: string) => {
    let out = '';
    for (const part of clean.split(by)) {
      const next = out ? out + by + part : part;
      if (next.length > most) break;
      out = next;
    }
    return out;
  };
  return cut(', ') || cut(' ') || clean.slice(0, most);
}

/** The plan as the site would keep it: spaces at the ends of its words are taken off. */
const tidy = (p: ReelPlan): ReelPlan => ({
  ...p, title: oneLine(p.title), shots: p.shots.map((s) => ({ ...s, words: oneLine(s.words), small: oneLine(s.small) })),
});
/** One text for one plan, whatever order its parts were written in: what two are compared by. */
export const planKey = (p: ReelPlan): string => {
  const t = tidy(p);
  return JSON.stringify([t.title, t.look, t.shots.map((s) => [s.src, s.video ?? '', s.from ?? 0, s.secs, s.focus, s.whole, s.words, s.small, s.look ?? '', s.join])]);
};
export const same = (a: ReelPlan, b: ReelPlan) => planKey(a) === planKey(b);

/* ---- the trip's photos, by where they are ------------------------------------------------- */

export interface MediaGroup {
  key: string;
  title: string;
  /** The entry's or the picture's day; empty for Instagram, whose posts each have their own. */
  day: string;
  items: ReelMedia[];
}

/** One group for each entry, then one for each picture, then Instagram, as `media` has them. */
export function groupMedia(media: readonly ReelMedia[]): MediaGroup[] {
  const groups = new Map<string, MediaGroup>();
  for (const m of media) {
    const key = m.from === 'pictures' ? `pictures:${m.day}:${m.title}` : m.from;
    let g = groups.get(key);
    if (!g) groups.set(key, g = { key, title: m.title, day: m.from === 'instagram' ? '' : m.day, items: [] });
    g.items.push(m);
  }
  return [...groups.values()];
}

/** What a shot was made from, or undefined when the trip no longer has it. */
export const mediaOf = (shot: Pick<Shot, 'src' | 'video'>, media: readonly ReelMedia[]) =>
  media.find((m) => m.src === shot.src && (shot.video === undefined || m.video === shot.video));

/* ---- the reel a trip starts with ---------------------------------------------------------- */

/**
 * What a shot keeps in view until somebody taps it: a little above the middle. A laptop shows less
 * than half the height of an upright photo, and about the middle of one it cut off more heads: of
 * the upright photos in the reels the trips start with, this kept the most. It leaves the words
 * where they were (./framing.ts).
 */
const MIDDLE: [number, number] = [0.5, 0.42];

/** A shot of `m` as a new one starts, with its place and day over it. */
function shotOf(m: ReelMedia, join: Join, secs: number): Shot {
  return {
    src: m.src, ...(m.video ? { video: m.video, from: 0 } : {}), secs, focus: [...MIDDLE], whole: false,
    words: shorten(m.place, LIMITS.words), small: shorten(dayWords(m.day), LIMITS.small), join,
  };
}

/** `n` of a list, the first and the last among them and the rest evenly between. */
function spread<T>(list: readonly T[], n: number): T[] {
  if (n >= list.length) return [...list];
  if (n === 1) return [list[0]];
  return Array.from({ length: n }, (_, i) => list[Math.round((i * (list.length - 1)) / (n - 1))]);
}

/**
 * `want` of the trip's photos: one from each entry, from entries spread over the trip when there
 * are more of those than shots; when there are fewer, more from the entries with the most. The
 * trip's pictures come in only when the entries run out, and Instagram after them.
 */
function choose(media: readonly ReelMedia[], want: number, hero: string | null | undefined): ReelMedia[] {
  const kind = (m: ReelMedia) => (m.from === 'pictures' ? 1 : m.from === 'instagram' ? 2 : 0);
  const taken: ReelMedia[] = [];
  for (const k of [0, 1, 2]) {
    const left = want - taken.length;
    if (left <= 0) break;
    const groups = groupMedia(media.filter((m) => kind(m) === k)).map((g) => ({ items: g.items, take: 1 }));
    if (groups.length > left) {
      for (const g of spread(groups, left)) taken.push(...pick(g.items, 1, hero));
      break;
    }
    for (let more = left - groups.length; more > 0; more--) {
      const open = groups.filter((g) => g.take < g.items.length);
      if (!open.length) break;
      open.reduce((a, b) => (b.items.length / (b.take + 1) > a.items.length / (a.take + 1) ? b : a)).take++;
    }
    for (const g of groups) taken.push(...pick(g.items, g.take, hero));
  }
  // In the trip's own order. A picture or a post goes in on its day; one with no day goes last.
  const place = new Map(media.map((m, i) => [m, i]));
  const day = (m: ReelMedia) => m.day || '9999';
  return taken.sort((a, b) => (day(a) < day(b) ? -1 : day(a) > day(b) ? 1 : place.get(a)! - place.get(b)!));
}

/** `n` photos from one entry. The trip's hero is always one of them: somebody chose that by hand. */
function pick(items: readonly ReelMedia[], n: number, hero: string | null | undefined): ReelMedia[] {
  const out = spread(items, n);
  const star = items.findIndex((m) => m.src === hero);
  if (star < 0 || out.includes(items[star])) return out;
  const gap = (m: ReelMedia) => Math.abs(items.indexOf(m) - star);
  const nearest = out.reduce((a, b) => (gap(b) < gap(a) ? b : a));
  return out.map((m) => (m === nearest ? items[star] : m));
}

/** The reel a trip starts with. With fewer than three photos it is too short to save: the page says so instead. */
export function suggest(media: readonly ReelMedia[], trip: { title: string; hero?: string | null }): ReelPlan {
  const seen = new Set<string>();
  const once = media.filter((m) => !seen.has(m.src) && seen.add(m.src));
  // Something moving catches the eye first.
  const lead = once.find((m) => m.video);
  const rest = once.filter((m) => m !== lead);
  const chosen = [...(lead ? [lead] : []), ...choose(rest, SHOTS - (lead ? 1 : 0), trip.hero)];
  const shots = chosen.map((m, i) => shotOf(m, TURNS[i % TURNS.length], ENDS));
  const plan: ReelPlan = { title: shorten(trip.title, LIMITS.title), look: FIRST_LOOK, shots };
  // The shots between the ends share what is left of the time, but none is too quick to see or stands too long.
  if (shots.length > 2) {
    const each = Math.min(3, Math.max(1.2, ENDS - (reelSecs(plan) - ABOUT) / (shots.length - 2)));
    shots.forEach((s, i) => { if (i && i < shots.length - 1) s.secs = Math.round(each * 10) / 10; });
  }
  return plan;
}

/* ---- changing it --------------------------------------------------------------------------- */

const withShots = (plan: ReelPlan, shots: Shot[]): ReelPlan => ({ ...plan, shots });

export const changeShot = (plan: ReelPlan, at: number, part: Partial<Shot>): ReelPlan =>
  withShots(plan, plan.shots.map((s, i) => (i === at ? { ...s, ...part } : s)));

export function moveShot(plan: ReelPlan, from: number, to: number): ReelPlan {
  if (to < 0 || to >= plan.shots.length || from === to) return plan;
  const shots = [...plan.shots];
  shots.splice(to, 0, ...shots.splice(from, 1));
  return withShots(plan, shots);
}

/**
 * Another photo or video in a shot's place. Its place and day come with it, but not over words
 * somebody wrote; how long it is and how it comes in are the shot's own, and stay. Choosing the
 * one it has already changes nothing.
 */
export function swapShot(plan: ReelPlan, at: number, m: ReelMedia, media: readonly ReelMedia[]): ReelPlan {
  const was = plan.shots[at];
  if (was.src === m.src && was.video === m.video) return plan;
  const old = mediaOf(was, media);
  const untouched = old ? shotOf(old, was.join, was.secs) : null;
  const now = shotOf(m, was.join, was.secs);
  const keep = (k: 'words' | 'small') => (untouched && was[k] === untouched[k] ? now[k] : was[k] || now[k]);
  return withShots(plan, plan.shots.map((s, i) => (i === at
    ? { ...now, words: keep('words'), small: keep('small'), ...(was.look ? { look: was.look } : {}) } : s)));
}

export const canAdd = (plan: ReelPlan) => plan.shots.length < LIMITS.shots.max;
export const canRemove = (plan: ReelPlan) => plan.shots.length > LIMITS.shots.min;

/** One more shot, at the end, coming in some way the one before it doesn't. */
export function addShot(plan: ReelPlan, m: ReelMedia): ReelPlan {
  if (!canAdd(plan)) return plan;
  const last = plan.shots.at(-1)?.join;
  return withShots(plan, [...plan.shots, shotOf(m, TURNS[(TURNS.indexOf(last ?? 'cut') + 1) % TURNS.length], 1.5)]);
}

export const removeShot = (plan: ReelPlan, at: number): ReelPlan =>
  (canRemove(plan) ? withShots(plan, plan.shots.filter((_, i) => i !== at)) : plan);

/** A shot taken out, back where it was, in the reel as it is by now: what was changed since stays changed. */
export const putBackShot = (plan: ReelPlan, at: number, shot: Shot): ReelPlan =>
  (canAdd(plan) ? withShots(plan, [...plan.shots.slice(0, at), shot, ...plan.shots.slice(at)]) : plan);

/* ---- what stands in the way of a save ------------------------------------------------------ */

export interface Problem {
  /** What it is said beside: a shot (from 0), the title, or the reel as a whole. */
  at: number | 'title' | 'reel';
  part?: 'photo' | 'words' | 'small';
  text: string;
}

/** Its length to say: the nearest second, but never "40" for one that is over 40. */
export function wholeSecs(plan: ReelPlan): number {
  const secs = reelSecs(plan);
  return secs > LIMITS.total ? Math.ceil(secs) : Math.round(secs);
}

export function problems(plan: ReelPlan, media: readonly ReelMedia[]): Problem[] {
  const out: Problem[] = [];
  const words = (text: string, most: number): string | null => {
    const t = oneLine(text);
    if (STRAY.test(t)) return 'A reel can’t show < or >. Take it out.';
    return t.length > most ? `That is ${t.length} letters, and ${most} is the most.` : null;
  };
  const title = words(plan.title, LIMITS.title);
  if (title) out.push({ at: 'title', text: title });
  plan.shots.forEach((s, at) => {
    if (!mediaOf(s, media)) out.push({ at, part: 'photo', text: `This ${s.video ? 'video' : 'photo'} isn’t in the trip any more. Choose another, or remove the shot.` });
    const place = words(s.words, LIMITS.words);
    if (place) out.push({ at, part: 'words', text: place });
    const date = words(s.small, LIMITS.small);
    if (date) out.push({ at, part: 'small', text: date });
  });
  if (reelSecs(plan) > LIMITS.total) {
    out.push({ at: 'reel', text: `The reel is ${wholeSecs(plan)} seconds long, and ${LIMITS.total} is the most. Make some shots shorter, or remove one.` });
  }
  // The server's own check, last: whatever it would say no to is said here first.
  if (!out.length) {
    try { readPlan(plan, media); } catch (e) { out.push({ at: 'reel', text: `This can’t be saved yet: ${(e as Error).message}.` }); }
  }
  return out;
}

/** The foot's one line: where things stand. What is wrong is said in full beside the thing itself. */
export function footLine({ problems: found, isNew, changed, hosted }: { problems: readonly Problem[]; isNew: boolean; changed: boolean; hosted: boolean }): string {
  if (found.length > 1) return `${found.length} things to fix first`;
  if (found.length) {
    const { at } = found[0];
    return at === 'title' ? 'The title has something to fix first' : at === 'reel' ? 'The reel has something to fix first' : `Shot ${at + 1} has something to fix first`;
  }
  if (isNew) return hosted ? 'Not on the site yet' : 'Not saved yet';
  return changed ? 'Unsaved changes' : 'No unsaved changes';
}

export const labelOf = (list: readonly { value: string; label: string }[], value: string) => list.find((l) => l.value === value)?.label ?? value;
export const lookLabel = (look: Look) => labelOf(LOOKS, look);
export const joinLabel = (join: Join) => labelOf(JOINS, join);

/** What a save would change on the site, for the review: the title and the filter in full, the shots by count. */
export function reviewChanges(was: ReelPlan, now: ReelPlan): Change[] {
  const [a, b] = [tidy(was), tidy(now)];
  const out: Change[] = [];
  if (a.title !== b.title) out.push({ label: 'Title', was: a.title || '(none)', now: b.title || '(none)' });
  if (a.look !== b.look) out.push({ label: 'Filter', was: lookLabel(a.look), now: lookLabel(b.look) });
  // A shot is the same one while it shows the same photo; one photo used twice counts twice.
  const left = [...a.shots];
  const kept: { was: Shot; now: Shot }[] = [];
  let added = 0;
  for (const s of b.shots) {
    const i = left.findIndex((o) => o.src === s.src);
    if (i < 0) added++; else kept.push({ was: left.splice(i, 1)[0], now: s });
  }
  const say = (plain: string) => out.push({ label: 'Shots', plain });
  if (added) say(`${added} added`);
  if (left.length) say(`${left.length} taken out`);
  const one = (s: Shot) => planKey({ title: '', look: a.look, shots: [s] });
  const edited = kept.filter((k) => one(k.was) !== one(k.now)).length;
  if (edited) say(`${edited} changed`);
  const order = kept.map((k) => a.shots.indexOf(k.was));
  if (order.some((n, i) => i && n < order[i - 1])) say('in a different order');
  return out;
}

/* ---- opening one: from its file, or from before the page went away ------------------------- */

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

/**
 * The plan in a reel's file, or null when it isn't one. A shot whose photo has left the trip is
 * no reason to refuse to open it: the page shows which, and a save waits until it is changed.
 */
export function readSaved(raw: unknown): ReelPlan | null {
  if (!isObject(raw) || !Array.isArray(raw.shots) || !raw.shots.every(isObject)) return null;
  try {
    return readPlan(raw, raw.shots.map((s) => ({ src: String(s.src), ...(s.video == null ? {} : { video: String(s.video) }) })));
  } catch { return null; }
}

/** What is put by as they work, so a phone that drops the page (or a reload after a conflict) loses nothing. */
export interface Draft {
  /** The version of the reel it was made from; null when there was none. */
  version: string | null;
  plan: ReelPlan;
}
export const draftText = (version: string | null, plan: ReelPlan) => JSON.stringify({ version, plan } satisfies Draft);
/** Read back as it was left: words half-typed, or a reel still too long, are no reason to lose it. */
export function readDraft(text: string | null): Draft | null {
  let raw: unknown;
  try { raw = JSON.parse(text ?? ''); } catch { return null; }
  if (!isObject(raw) || !isObject(raw.plan) || !(raw.version === null || typeof raw.version === 'string')) return null;
  const { plan, version } = raw;
  if (typeof plan.title !== 'string' || !Array.isArray(plan.shots) || !plan.shots.every((s) => isObject(s) && typeof s.words === 'string' && typeof s.small === 'string')) return null;
  if (plan.shots.length < LIMITS.shots.min || plan.shots.length > LIMITS.shots.max) return null;
  // Everything else about each shot has to be what a shot has: asked of three of it, with no words, so that nothing else is in question.
  const fits = (s: object) => readSaved({ ...plan, title: '', shots: Array(LIMITS.shots.min).fill({ ...s, words: '', small: '' }) });
  if (!plan.shots.every(fits)) return null;
  return { version, plan: plan as unknown as ReelPlan };
}

/* ---- playing it ---------------------------------------------------------------------------- */

/** The plan without the shots whose photo has gone, and which shot each of what is left is. */
export function playable(plan: ReelPlan, media: readonly ReelMedia[]): { plan: ReelPlan; shots: number[] } {
  const shots = plan.shots.flatMap((s, i) => (mediaOf(s, media) ? [i] : []));
  return { plan: shots.length === plan.shots.length ? plan : withShots(plan, shots.map((i) => plan.shots[i])), shots };
}

/** The moment a shot is shown at while it is worked on: its own middle, where its words are out. */
export function stillAt(plan: ReelPlan, shot: number): number {
  const { start, end } = timeline(plan)[shot];
  return (start + end) / 2;
}

/** The part of a photo that a screen of `shape` shows about the point to keep in view, as shares of the photo. `ratio` is its width over its height. */
export function cropOf(ratio: number, shape: Shape, focus: readonly [number, number]): { x: number; y: number; w: number; h: number } {
  const screen = SHAPES[shape].w / SHAPES[shape].h;
  const w = Math.min(1, screen / ratio);
  const h = Math.min(1, ratio / screen);
  const hold = (point: number, size: number) => Math.min(1 - size, Math.max(0, point - size / 2));
  return { x: hold(focus[0], w), y: hold(focus[1], h), w, h };
}
