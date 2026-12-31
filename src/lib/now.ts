/**
 * What the home page leads with: the trip they are on — or, between trips, the
 * latest one — and how it is going. Where they are and how it feels are read
 * from the entries themselves: the place an entry is pinned to and the meters
 * it was given in the editor. Nothing here is guessed from photographs: a place
 * shows on the front page only when someone put it on an entry.
 */
import type { Meter } from '../data/tags.ts';

const DAY = 86_400_000;

export interface TripLike { id: string; data: { dateStart: Date; dateEnd: Date } }
export interface EntryLike {
  id: string;
  data: {
    title: string;
    date: Date;
    meters: Partial<Record<Meter, number>>;
    location?: { name: string; lat?: number; lng?: number };
    via?: { lat: number; lng: number }[];
  };
}

/**
 * The trip under way (its last day counts to the end of that day), else the
 * latest one that has started. Null before the first trip.
 */
export function focusTrip<T extends TripLike>(trips: T[], now: Date): { trip: T; away: boolean } | null {
  const started = trips.filter((t) => +t.data.dateStart <= +now).sort((a, b) => +b.data.dateStart - +a.data.dateStart);
  const away = started.find((t) => +now < +t.data.dateEnd + DAY);
  const trip = away ?? started[0];
  return trip ? { trip, away: !!away } : null;
}

const byDate = <E extends EntryLike>(entries: E[]) => [...entries].sort((a, b) => +a.data.date - +b.data.date);

export interface Reading<E extends EntryLike = EntryLike> {
  /** The most recent entry that rated it, and what it said (0–3). */
  latest: { level: number; entry: E } | null;
  /** The mean over every entry that rated it; null when none did. */
  average: number | null;
  /** How many entries rated it. */
  rated: number;
}

/** One meter over a trip's entries. */
export function reading<E extends EntryLike>(entries: E[], meter: Meter): Reading<E> {
  const rated = byDate(entries).filter((e) => e.data.meters[meter] != null);
  if (!rated.length) return { latest: null, average: null, rated: 0 };
  const last = rated[rated.length - 1];
  const sum = rated.reduce((n, e) => n + e.data.meters[meter]!, 0);
  return { latest: { level: last.data.meters[meter]!, entry: last }, average: sum / rated.length, rated: rated.length };
}

export interface Stop<E extends EntryLike = EntryLike> {
  name: string;
  lat: number;
  lng: number;
  entry: E;
  /** [lng, lat] of what they came through to get here: the stops on the way. */
  via: [number, number][];
}

/** Every entry pinned to the map, oldest first; staying put for several entries is one stop. */
export function trail<E extends EntryLike>(entries: E[]): Stop<E>[] {
  const out: Stop<E>[] = [];
  for (const e of byDate(entries)) {
    const at = e.data.location;
    if (at?.lat == null || at.lng == null) continue;
    const prev = out[out.length - 1];
    const via = (e.data.via ?? []).map((v) => [v.lng, v.lat] as [number, number]);
    if (prev && prev.lat === at.lat && prev.lng === at.lng) {
      // Out and back again from the same place: by way of it, then on round.
      out[out.length - 1] = { ...prev, name: at.name, entry: e, via: via.length ? [...prev.via, [at.lng, at.lat], ...via] : prev.via };
      continue;
    }
    out.push({ name: at.name, lat: at.lat, lng: at.lng, entry: e, via });
  }
  return out;
}

/** The latest place an entry names, pinned or not: "where are we now". */
export function lastPlace<E extends EntryLike>(entries: E[]): { name: string; lat?: number; lng?: number; entry: E } | null {
  const named = byDate(entries).filter((e) => e.data.location?.name);
  const e = named[named.length - 1];
  return e ? { ...e.data.location!, entry: e } : null;
}

/** "21.03° N, 105.85° E" — to the hundredth of a degree, about a kilometre. */
export function fmtCoords(lat: number, lng: number): string {
  const part = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(2)}° ${v < 0 ? neg : pos}`;
  return `${part(lat, 'N', 'S')}, ${part(lng, 'E', 'W')}`;
}

/** The dial: a reading of 0–3 as degrees from straight up, each level in the middle of its quarter. */
export const needleTurn = (level: number) => (Math.max(0, Math.min(3, level)) + 0.5) * 45 - 90;
