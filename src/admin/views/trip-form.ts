/**
 * What the trip editor works out, away from how it is drawn: what the form's boxes add up to,
 * what a save would change, and the words for each. Pure, so it is tested.
 */

/** A trip as the editor saves it: the `edit` in the body sent to /api/admin/trip. */
export interface State {
  title: string;
  shortTitle: string;
  dateStart: string;
  dateEnd: string;
  countries: string[];
  regions: string[];
  summary: string;
  summaryNeedsReview: boolean;
  hero: string | null;
  startHere: string | null;
  /** The pictures waiting for its next reel. None are when the ones ticked are the ones in the reel it has. */
  reelPhotos: string[];
}

/** The form's boxes as they stand, before any tidying. */
export interface Boxes {
  title: string;
  shortTitle: string;
  dateStart: string;
  dateEnd: string;
  /** In the order they were added. */
  countries: readonly string[];
  /** One box, a comma between each. */
  regions: string;
  summary: string;
  /** "Still a placeholder". */
  needs: boolean;
  /** The chosen radio's value: a photograph, `''` for "No hero", null when no radio is chosen. */
  hero: string | null;
  /** The chosen entry's slug; `''` for "(none)". */
  startHere: string;
  /** The pictures ticked for the reel. */
  reelPhotos: readonly string[];
}

/** An entry of the trip, as far as the words here need it. */
export interface EntryName { slug: string; title: string }

/** An entry's photographs in the hero picker. `show` is false for a format browsers can't draw. */
export interface PhotoGroup { slug: string; title: string; date: string; photos: { src: string; show: boolean }[] }

/** Runs of spaces and line breaks become one space, and the ends are trimmed: how a summary is kept. */
export const collapse = (s: string) => s.replace(/\s+/g, ' ').trim();

/**
 * What the boxes add up to. With no radio chosen the hero is one that can't be picked (a HEIC,
 * say): it is kept as saved. "No hero" is a separate choice, made on purpose.
 * `inReel` is the pictures in the reel the trip has.
 */
export function current(b: Boxes, saved: Pick<State, 'hero'>, inReel: readonly string[] = []): State {
  return {
    title: b.title.trim(),
    shortTitle: b.shortTitle.trim(),
    dateStart: b.dateStart,
    dateEnd: b.dateEnd,
    countries: [...b.countries],
    regions: b.regions.split(',').map((r) => r.trim()).filter(Boolean),
    summary: collapse(b.summary),
    summaryNeedsReview: b.needs,
    hero: b.hero === null ? saved.hero : b.hero || null,
    startHere: b.startHere || null,
    reelPhotos: waiting(b.reelPhotos, inReel),
  };
}

const sameOnes = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((src) => b.includes(src));
/** Of the pictures chosen, the ones that wait for a reel to be made: none, when it is the reel there is. */
export const waiting = (chosen: readonly string[], inReel: readonly string[]): string[] => (sameOnes(chosen, inReel) ? [] : [...chosen]);

/** The boxes as the page first draws them, hero aside (see `startPick`). With no pictures waiting, the ones in its reel are ticked. */
export function startBoxes(saved: State, entries: readonly EntryName[], inReel: readonly string[] = []): Omit<Boxes, 'hero'> {
  return {
    title: saved.title,
    shortTitle: saved.shortTitle,
    dateStart: saved.dateStart,
    dateEnd: saved.dateEnd,
    countries: saved.countries,
    regions: saved.regions.join(', '),
    summary: saved.summary,
    needs: saved.summaryNeedsReview,
    // An entry that has since gone can't be shown in the list: the list says "(none)", and so does this.
    startHere: saved.startHere !== null && entries.some((e) => e.slug === saved.startHere) ? saved.startHere : '',
    reelPhotos: saved.reelPhotos.length ? saved.reelPhotos : inReel,
  };
}

/** True when the summary box no longer says what is saved: the placeholder has been written over. */
export const rewritten = (box: string, saved: string) => collapse(box) !== saved;

// ---- the hero picker ---------------------------------------------------------------------

/** The "No hero" radio. Photographs are named by where they sit, since one can be in two entries. */
export const NO_HERO = 'none';
export const photoKey = (entry: number, photo: number) => `${entry}:${photo}`;

/**
 * The radio that starts chosen. Null when none can be: the hero is a file that can't be shown,
 * or is no longer among the trip's photographs. Where a photograph appears twice, the last one,
 * as a browser settles a group of radios.
 */
export function startPick(hero: string | null, groups: readonly PhotoGroup[]): string | null {
  if (!hero) return NO_HERO;
  let found: string | null = null;
  groups.forEach((g, i) => g.photos.forEach((p, j) => { if (p.show && p.src === hero) found = photoKey(i, j); }));
  return found;
}

/** The value of the chosen radio, as `Boxes.hero` wants it. */
export function pickedHero(pick: string | null, groups: readonly PhotoGroup[]): string | null {
  if (pick === null) return null;
  if (pick === NO_HERO) return '';
  const [i, j] = pick.split(':').map(Number);
  return groups[i]?.photos[j]?.src ?? null;
}

// ---- dates -------------------------------------------------------------------------------

/** Inclusive day count, in UTC so no time zone can shift it by one. */
export const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000) + 1;

/** The line under the dates. `tone` only colours it: the words say what is wrong. */
export interface DayLine { text: string; tone?: 'warn' | 'bad' }

export function dayLine(start: string, end: string, suspiciousDays: number): DayLine {
  const days = start && end ? daysBetween(start, end) : NaN;
  if (Number.isNaN(days)) return { text: '' };
  if (days < 1) return { text: 'The last day is before the first.', tone: 'bad' };
  const text = `${days} ${days === 1 ? 'day' : 'days'}`;
  return days > suspiciousDays ? { text: `${text} — that looks like publish dates, not travel`, tone: 'warn' } : { text };
}

// ---- what a save would change ------------------------------------------------------------

export const LABEL: Record<keyof State, string> = {
  title: 'Title', shortTitle: 'Short title', dateStart: 'First day', dateEnd: 'Last day',
  countries: 'Countries', regions: 'Regions', summary: 'Summary', summaryNeedsReview: 'Placeholder flag',
  hero: 'Hero', startHere: 'Start here', reelPhotos: 'Pictures for the reel',
};

const pictures = (n: number) => `${n} ${n === 1 ? 'picture' : 'pictures'}`;

/** One field's value in the review's words. */
export function show(k: keyof State, v: unknown, names: Readonly<Record<string, string>>, entries: readonly EntryName[], inReel: readonly string[] = []): string {
  if (v == null || v === '') return '(none)';
  if (k === 'countries') return (v as string[]).map((c) => names[c] ?? c).join(', ');
  if (k === 'regions') return (v as string[]).join(', ') || '(none)';
  if (k === 'summaryNeedsReview') return v ? 'still a placeholder' : 'written';
  if (k === 'hero') return String(v).split('/').slice(-2).join('/');
  if (k === 'reelPhotos') return (v as string[]).length ? pictures((v as string[]).length) : inReel.length ? `the ${inReel.length} in its reel` : '(none)';
  if (k === 'startHere') return entries.find((e) => e.slug === v)?.title ?? String(v);
  return String(v);
}

export interface FieldChange { k: keyof State; label: string; from: string; to: string }

/** Every field that differs from what is saved, in the form's order. */
export function changes(orig: State, cur: State, names: Readonly<Record<string, string>>, entries: readonly EntryName[], inReel: readonly string[] = []): FieldChange[] {
  return (Object.keys(LABEL) as (keyof State)[])
    .filter((k) => JSON.stringify(cur[k]) !== JSON.stringify(orig[k]))
    .map((k) => ({ k, label: LABEL[k], from: show(k, orig[k], names, entries, inReel), to: show(k, cur[k], names, entries, inReel) + (k === 'reelPhotos' ? fresh(orig, cur, inReel) : '') }));
}

/** How many of the pictures weren't there before: as many can go as come, and the count alone wouldn't say so. */
function fresh(orig: State, cur: State, inReel: readonly string[]): string {
  const before = orig.reelPhotos.length ? orig.reelPhotos : inReel;
  const n = cur.reelPhotos.filter((src) => !before.includes(src)).length;
  return n && before.length ? `, ${n} of them new` : '';
}

/** What is sent to be saved. The pictures for the reel go only when they were changed, so that a save about something else leaves them alone. */
export function toSend(orig: State, cur: State): Omit<State, 'reelPhotos'> & Partial<Pick<State, 'reelPhotos'>> {
  if (JSON.stringify(orig.reelPhotos) !== JSON.stringify(cur.reelPhotos)) return cur;
  const { reelPhotos: _, ...rest } = cur;
  return rest;
}

/** What the page says of the pictures for the reel, under them. `least` is the fewest a reel takes. */
export function reelLine({ chosen, inReel, saved, least, button }: {
  /** The ones ticked. */
  chosen: readonly string[];
  /** The ones in the reel the trip has; empty when it has none. */
  inReel: readonly string[];
  /** Nothing about them is waiting to be saved. */
  saved: boolean;
  least: number;
  /** What the button that saves the page is called. */
  button: string;
}): string {
  const n = chosen.length;
  // The way to the reel is shut until they are saved, so that is always said.
  const first = saved ? '' : ` Press “${button}” below to keep ${n === 1 ? 'it' : n ? 'them' : 'it that way'}, then open the trip reel.`;
  if (!n) return (inReel.length ? 'None chosen, so the reel stays as it is.' : 'None chosen yet, so the site picks them for you when you open the trip reel.') + first;
  if (sameOnes(chosen, inReel)) return `The ${pictures(n)} in the trip’s reel.${first}`;
  if (n < least) return `${pictures(n)} chosen. A reel needs at least ${least}, so ${n === 1 ? 'it isn’t' : 'they aren’t'} used yet.${first}`;
  return `${pictures(n)} chosen.${first || ' Open the trip reel to see them move, and to put it on the trip’s page.'}`;
}

/** The foot's line: how much is waiting to be saved. */
export const unsavedLine = (n: number) => (n ? `${n} unsaved ${n === 1 ? 'change' : 'changes'}` : 'No unsaved changes');

// ---- the words after a save --------------------------------------------------------------

/** Someone else saved first (the server answered 409). */
export const CONFLICT =
  'Nothing was saved: someone else changed this trip since the page loaded. Note what you changed, reload the page, and make your changes again.';

/** What the foot says once a save has gone through. No commit means the file already said all of it. */
export function savedNote(hosted: boolean, commit: string | null | undefined): string {
  if (!commit) return 'Nothing needed saving.';
  return hosted
    ? `Published as ${commit}. The live site updates in a minute or two.`
    : `Saved on this laptop as ${commit}. Publish from the Tags page.`;
}
