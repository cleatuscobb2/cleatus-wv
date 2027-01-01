/**
 * Read and surgically edit a trip's frontmatter — the /admin/trips editor.
 *
 * Same rules as frontmatter.ts: each edit replaces exactly its own line, nothing
 * is re-serialised, and a missing line is an error rather than a guess. Derived
 * numbers that depend on an edited field (`stats.days` from the dates,
 * `stats.countriesCount` from the countries) are rewritten with it, so the page
 * never shows a fixed date range next to the old day count.
 */
import { COUNTRY_NAMES } from '../data/trip-meta.ts';
import { jsonOr, line, list, replaceLine, splitFrontmatter } from './frontmatter.ts';
import { LIMITS } from './reel.ts';

export interface TripMetaRead {
  title: string;
  shortTitle: string;
  year: number;
  dateStart: string;
  dateEnd: string;
  countries: string[];
  regions: string[];
  summary: string;
  summaryNeedsReview: boolean;
  hero: string | null;
  startHere: string | null;
  /** The pictures chosen for the trip's next reel; empty when none are waiting. */
  reelPhotos: string[];
  days: number;
  entries: number;
  handEdited: boolean;
}

export interface TripEdit {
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
  /** Left out when they weren't changed: what the trip has then stays as it is. */
  reelPhotos?: string[];
}

const str = (raw: string | null) => (raw == null || raw === 'null' ? null : raw.startsWith('"') ? jsonOr(raw, raw) : raw);

export function readTrip(text: string): TripMetaRead {
  const { head } = splitFrontmatter(text);
  return {
    title: str(line(head, 'title')) ?? '',
    shortTitle: str(line(head, 'shortTitle')) ?? '',
    year: Number(line(head, 'year')) || 0,
    dateStart: line(head, 'dateStart') ?? '',
    dateEnd: line(head, 'dateEnd') ?? '',
    countries: jsonOr<string[]>(line(head, 'countries'), []),
    regions: jsonOr<string[]>(line(head, 'regions'), []),
    summary: str(line(head, 'summary')) ?? '',
    summaryNeedsReview: line(head, 'summaryNeedsReview') !== 'false',
    hero: str(line(head, 'hero')),
    startHere: str(line(head, 'startHere')),
    reelPhotos: srcs(jsonOr<unknown>(line(head, 'reelPhotos'), [])),
    days: Number(line(head, '  days')) || 0,
    entries: Number(line(head, '  entries')) || 0,
    handEdited: line(head, 'handEdited') === 'true',
  };
}

const srcs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((s): s is string => typeof s === 'string') : []);

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Inclusive day count, in UTC so no time zone can shift it by one. */
export function daysBetween(start: string, end: string): number {
  return Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000) + 1;
}

const oneLine = (s: unknown, max: number, what: string) => {
  const v = String(s ?? '').replace(/\s+/g, ' ').trim();
  if (!v) throw new Error(`${what} can't be empty`);
  if (v.length > max) throw new Error(`${what} is longer than ${max} characters`);
  return v;
};

export const isShowableImage = (src: string) => /\.(jpe?g|png|gif|webp|avif)$/i.test(src);

/**
 * Validate against the schema's rules and against this trip's own content:
 * the hero must be one of the trip's photographs, startHere one of its entries,
 * and the pictures for the reel among what a reel of it can be made from (`reelMedia`, tripMedia's).
 */
export function validateTripEdit(
  raw: unknown,
  ctx: { photos: string[]; entrySlugs: string[]; currentHero?: string | null; reelMedia?: readonly string[] },
): TripEdit {
  const v = (raw ?? {}) as Record<string, unknown>;

  const dateStart = String(v.dateStart ?? '');
  const dateEnd = String(v.dateEnd ?? '');
  if (!ISO_DATE.test(dateStart) || Number.isNaN(Date.parse(dateStart))) throw new Error('start date is not a date');
  if (!ISO_DATE.test(dateEnd) || Number.isNaN(Date.parse(dateEnd))) throw new Error('end date is not a date');
  if (dateEnd < dateStart) throw new Error('the trip ends before it starts');

  if (!Array.isArray(v.countries) || !v.countries.length) throw new Error('a trip needs at least one country');
  const countries = [...new Set(v.countries.map(String))];
  const unknown = countries.filter((c) => !(c in COUNTRY_NAMES));
  if (unknown.length) throw new Error(`the map doesn't know ${unknown.join(', ')} yet`);

  const regions = Array.isArray(v.regions)
    ? [...new Set(v.regions.map((r) => String(r).replace(/\s+/g, ' ').trim()).filter(Boolean))]
    : [];
  if (regions.length > 12 || regions.some((r) => r.length > 40)) throw new Error('too many regions, or one is too long');

  const hero = v.hero == null || v.hero === '' ? null : String(v.hero);
  if (hero && !ctx.photos.includes(hero)) throw new Error('the hero must be one of this trip’s photographs');
  // A hero already in place is left alone whatever its format; only a newly
  // chosen one has to be something browsers can show.
  if (hero && hero !== ctx.currentHero && !isShowableImage(hero)) throw new Error('that photograph’s format won’t show in most browsers');

  const startHere = v.startHere == null || v.startHere === '' ? null : String(v.startHere);
  if (startHere && !ctx.entrySlugs.includes(startHere)) throw new Error('“start here” must be one of this trip’s entries');

  let reelPhotos: string[] | undefined;
  if (v.reelPhotos !== undefined) {
    const chosen = new Set(srcs(v.reelPhotos));
    if (!Array.isArray(v.reelPhotos) || chosen.size !== v.reelPhotos.length) throw new Error('the pictures for the reel didn’t arrive as they should — try again');
    if (chosen.size > LIMITS.shots.max) throw new Error(`a reel takes at most ${LIMITS.shots.max} pictures`);
    // In the trip's own order, whatever order they were ticked in.
    reelPhotos = (ctx.reelMedia ?? []).filter((src) => chosen.has(src));
    if (reelPhotos.length < chosen.size) throw new Error('a picture chosen for the reel isn’t among this trip’s any more — reload the page and choose again');
  }

  return {
    title: oneLine(v.title, 120, 'the title'),
    shortTitle: oneLine(v.shortTitle, 40, 'the short title'),
    dateStart,
    dateEnd,
    countries,
    regions,
    summary: oneLine(v.summary, 600, 'the summary'),
    summaryNeedsReview: v.summaryNeedsReview === true,
    hero,
    startHere,
    ...(reelPhotos ? { reelPhotos } : {}),
  };
}

export function applyTripEdit(text: string, e: TripEdit): string {
  const { head, rest } = splitFrontmatter(text);
  let h = head;
  h = replaceLine(h, 'title', JSON.stringify(e.title));
  h = replaceLine(h, 'shortTitle', JSON.stringify(e.shortTitle));
  h = replaceLine(h, 'dateStart', e.dateStart);
  h = replaceLine(h, 'dateEnd', e.dateEnd);
  h = replaceLine(h, 'countries', list(e.countries));
  h = replaceLine(h, 'regions', list(e.regions));
  h = replaceLine(h, 'summary', JSON.stringify(e.summary));
  h = replaceLine(h, 'summaryNeedsReview', String(e.summaryNeedsReview));
  h = replaceLine(h, 'hero', e.hero ? JSON.stringify(e.hero) : 'null');
  h = replaceLine(h, '  days', String(daysBetween(e.dateStart, e.dateEnd)));
  h = replaceLine(h, '  countriesCount', String(e.countries.length));
  h = e.startHere ? upsertLine(h, 'startHere', JSON.stringify(e.startHere)) : h.replace(/\nstartHere:.*$/m, '');
  if (e.reelPhotos) h = e.reelPhotos.length ? upsertLine(h, 'reelPhotos', list(e.reelPhotos)) : noReelPhotos(h);
  // Marks the trip as touched by a person, so gen-trips keeps these edits.
  h = upsertLine(h, 'handEdited', 'true');
  return h + rest;
}

const noReelPhotos = (head: string) => head.replace(/\nreelPhotos:.*$/m, '');

/** The trip's file once its reel has been saved: the pictures that were waiting for one are in it. The same text when there were none. */
export function reelPhotosUsed(text: string): string {
  const { head, rest } = splitFrontmatter(text);
  return noReelPhotos(head) + rest;
}

/** Replace a top-level line, or add it at the end of the frontmatter if absent. */
function upsertLine(head: string, key: string, value: string) {
  return new RegExp(`^${key}:`, 'm').test(head) ? replaceLine(head, key, value) : `${head}\n${key}: ${value}`;
}

/** Every photograph an entry shows, in order of appearance. */
export function photosIn(entryText: string): string[] {
  return [...entryText.matchAll(/\/photos\/[^"'\s)>]+?\.(?:jpe?g|png|gif|webp|avif|heic)\b/gi)].map((m) => m[0]);
}
