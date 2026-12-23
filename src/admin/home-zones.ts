/**
 * Home never goes on the public map.
 *
 * Every position the admin is about to save passes through here first. Two
 * rules:
 *
 *   1. Home zones. HOME_ZONES (set in Vercel by the owners, never in this
 *      repository) lists circles around the places they live:
 *      "lat,lng,km; lat,lng,km". A position inside one is refused, whatever
 *      its source.
 *   2. Positions nobody chose by hand — the phone's own fix, a photograph's
 *      GPS — must also lie in one of the trip's countries. And while no home
 *      zone is configured they are refused anywhere in the home country: with
 *      nothing to measure against, the careful answer is no.
 *
 * A place found by name or typed in as numbers was chosen deliberately, so
 * only the first rule applies to it.
 *
 * Nothing here logs or returns a coordinate.
 */
import { env } from './mode.ts';

/** Already public: the map page says the US is home. Which part of it is not. */
export const HOME_COUNTRY = 'US';
const DEFAULT_KM = 25;
const EARTH_KM = 6371;

export interface Zone { lat: number; lng: number; km: number }
export interface Zones { zones: Zone[]; /** Set, but not readable: refuse rather than guess. */ bad: boolean }

/** "lat,lng,km; lat,lng,km" — the radius may be left off (25 km). */
export function zonesFrom(raw: string | undefined): Zones {
  const parts = String(raw ?? '').split(/[;\n|]+/).map((s) => s.trim()).filter(Boolean);
  const zones: Zone[] = [];
  let bad = false;
  for (const part of parts) {
    const bits = part.split(/[,\s]+/).filter(Boolean);
    const [lat, lng, km = DEFAULT_KM] = bits.map(Number);
    if (bits.length < 2 || bits.length > 3 || ![lat, lng, km].every(Number.isFinite)
        || Math.abs(lat) > 90 || Math.abs(lng) > 180 || km <= 0 || km > 500) { bad = true; continue; }
    zones.push({ lat, lng, km });
  }
  return { zones, bad };
}

export const homeZones = (): Zones => zonesFrom(env('HOME_ZONES'));

const rad = (d: number) => (d * Math.PI) / 180;
export function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const nearHome = (zones: Zone[], lat: number, lng: number) =>
  zones.some((z) => kmBetween(z.lat, z.lng, lat, lng) <= z.km);

export type Why = 'home' | 'config' | 'elsewhere' | 'unguarded';
export type Verdict = { ok: true } | { ok: false; why: Why };

export interface VetOptions {
  zones: Zones;
  /** True for a position nobody chose by hand: the phone's fix, a photograph's GPS. */
  auto?: boolean;
  /** The trip's countries (ISO alpha-2), when it has a trip. */
  countries?: string[];
  /** The country a point is in; passed in so this file stays free of map data. */
  countryOf?: (lng: number, lat: number, prefer?: string[]) => string | null;
}

export function vetPosition(lat: number, lng: number, o: VetOptions): Verdict {
  if (o.zones.bad) return { ok: false, why: 'config' };
  if (nearHome(o.zones.zones, lat, lng)) return { ok: false, why: 'home' };
  if (!o.auto) return { ok: true };
  const country = o.countryOf ? o.countryOf(lng, lat, o.countries ?? []) : null;
  if (o.countries?.length && (!country || !o.countries.includes(country))) return { ok: false, why: 'elsewhere' };
  // No zone to measure against, and it may be home: leave it off. At sea counts as unknown.
  if (!o.zones.zones.length && (country == null || country === HOME_COUNTRY)) return { ok: false, why: 'unguarded' };
  return { ok: true };
}

/** What to tell the person at the keyboard. Never says where home is. */
export const WHY: Record<Why, string> = {
  home: 'That position is too close to home to go on the public map. Use the place the entry is about instead.',
  config: 'The HOME_ZONES setting can’t be read, so no position can be checked against it. Fix it in Vercel, then try again.',
  elsewhere: 'That position isn’t in one of this trip’s countries, so it was left off. Find the place by name, or type its latitude and longitude.',
  unguarded: 'Positions in the US are left off until the HOME_ZONES setting says where home is. Find the place by name, or type its latitude and longitude.',
};

/** A location about to be saved: returns it untouched, or throws with the reason. */
export function homeSafe<T>(location: T, zones: Zones = homeZones()): T {
  const v = location as { lat?: unknown; lng?: unknown } | null;
  if (v == null || v.lat == null || v.lng == null || v.lat === '' || v.lng === '') return location;
  const verdict = vetPosition(Number(v.lat), Number(v.lng), { zones });
  if (!verdict.ok) throw new Error(WHY[verdict.why]);
  return location;
}
