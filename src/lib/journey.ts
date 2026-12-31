/**
 * What the maps and the story flow need to know about each entry: where it
 * happened, what kind of day it was, and how it felt. Server-side only; the
 * results are handed to the client scripts as JSON.
 *
 * "Kinds" are the tags plus `cried` (Beth cried), in the order that decides
 * which one an entry's marker shows when it has several — the most
 * story-worthy first.
 */
import { TAGS, TAG_ICONS, TAG_LABELS, BETH_CRIED_ICON, METERS, type Tag, type Meter } from '../data/tags.ts';
import type { Via, Way } from '../data/ways.ts';
import { entrySlug, fmtDateShort, tripIdOf, type Entry } from './entries.ts';
import { firstStill } from './entry-media.ts';

export type Kind = Tag | 'cried';

export const KIND_ORDER: Kind[] = [
  // The holidays come straight after Beth crying, so a Christmas or New Year's stop always shows as one.
  'cried', 'christmas', 'new-year', 'near-miss', 'diving', 'altitude', 'glacier', 'trekking', 'wildlife', 'illness',
  'celebration', 'gear-failure', 'border-crossing', 'unesco', 'food', 'culture', 'history', 'water',
  'weather', 'people', 'city', 'transport', 'logistics', 'rest-day',
];
// Every tag must have a place in the order, or its entries would never show.
for (const t of TAGS) if (!KIND_ORDER.includes(t)) throw new Error(`journey.ts: KIND_ORDER is missing ${t}`);

export const KIND_ICONS: Record<Kind, string> = { ...TAG_ICONS, cried: BETH_CRIED_ICON };
export const KIND_LABELS: Record<Kind, string> = { ...TAG_LABELS, cried: 'Beth cried' };

export const kindsOf = (e: Entry): Kind[] =>
  KIND_ORDER.filter((k) => (k === 'cried' ? e.data.bethCried : e.data.tags.includes(k)));

export interface JourneyPoint {
  slug: string;
  href: string;
  title: string;
  /** ISO date */
  date: string;
  when: string;
  day: number | null;
  place: string;
  lat: number;
  lng: number;
  kinds: Kind[];
  meters: Partial<Record<Meter, number>>;
  elevationFt: number | null;
  /** The day's leg, where a trek entry logged one — labels the line into this stop. */
  distanceMi: number | null;
  photo: string | null;
  /** The road or track in from the previous point, where it isn't a straight line. */
  path: [number, number][] | null;
  pathLabel: string | null;
  /** How they got here from the previous point; null where nobody wrote it down. */
  by: Way | null;
  /** The stops on the way here from the previous point; `by` is then the last leg. */
  via: Via[];
}

export const firstPhoto = (e: Entry) => firstStill(e.body);

/** Entries with coordinates, in the order given (already chronological). */
export function journeyPoints(entries: Entry[]): JourneyPoint[] {
  return entries
    .filter((e) => e.data.location?.lat != null && e.data.location?.lng != null)
    .map((e) => ({
      slug: entrySlug(e),
      href: `/${tripIdOf(e)}/${entrySlug(e)}/`,
      title: e.data.title,
      date: e.data.date.toISOString().slice(0, 10),
      when: fmtDateShort(e.data.date),
      day: e.data.day,
      place: e.data.location!.name,
      lat: e.data.location!.lat!,
      lng: e.data.location!.lng!,
      kinds: kindsOf(e),
      meters: Object.fromEntries(METERS.filter((m) => e.data.meters[m] != null).map((m) => [m, e.data.meters[m]!])),
      elevationFt: e.data.leg?.elevationHighFt ?? e.data.location?.elevationFt ?? null,
      distanceMi: e.data.leg?.distanceMi ?? null,
      photo: firstPhoto(e),
      path: e.data.pathIn?.coords ?? null,
      pathLabel: e.data.pathIn?.label ?? null,
      // A day with trek miles logged was walked, unless it says otherwise.
      by: e.data.arrivedBy ?? (e.data.leg?.distanceMi != null ? 'foot' : null),
      via: e.data.via ?? [],
    }));
}

/** Meter totals and peaks across a trip, for the teasers. */
export function peakOf(entries: Entry[], m: Meter): Entry | undefined {
  let best: Entry | undefined;
  for (const e of entries) {
    const v = e.data.meters[m] ?? -1;
    if (v >= 2 && (!best || v > (best.data.meters[m] ?? -1))) best = e;
  }
  return best;
}
