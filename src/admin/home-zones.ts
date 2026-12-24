/**
 * Home never goes on the public map: the rules.
 *
 * Every position the admin is about to use or save is judged here. The setting
 * and the map data the rules need are read on the server, in ./home-guard.ts;
 * this file only decides.
 *
 *   1. Home zones. HOME_ZONES (set by the owners, never in this repository)
 *      lists circles around the places they live: "lat,lng,km; lat,lng,km".
 *      A position inside one is refused, whatever its source.
 *   2. While no zone is configured there is nothing to measure against, so
 *      every position in the home country is refused, whoever chose it.
 *   3. A position nobody chose by hand — the phone's own fix, a photograph's
 *      GPS, or one that arrives without saying where it came from — must also
 *      lie in one of the trip's countries.
 *
 * Nothing here logs or returns a coordinate.
 */

/** Already public: the map page says the US is home. Which part of it is not. */
export const HOME_COUNTRY = 'US';
/** The same country as the map data draws it: the territories have outlines and codes of their own. */
export const HOME_COUNTRIES = [HOME_COUNTRY, 'PR', 'VI', 'GU', 'MP', 'AS', 'UM'];
const DEFAULT_KM = 25;
const EARTH_KM = 6371;

export interface Zone { lat: number; lng: number; km: number }
export interface Zones { zones: Zone[]; /** Set, but not readable: refuse rather than guess. */ bad: boolean }

/** Plain decimals only: "0x26" and "1e1" are numbers to JavaScript and typing mistakes to everyone else. */
const DECIMAL = /^[-+]?\d+(?:\.\d+)?$/;

/** "lat,lng,km; lat,lng,km" — the radius may be left off (25 km). */
export function zonesFrom(raw: string | undefined): Zones {
  const parts = String(raw ?? '').split(/[;\n|]+/).map((s) => s.trim()).filter(Boolean);
  const zones: Zone[] = [];
  let bad = false;
  for (const part of parts) {
    const bits = part.split(/[,\s]+/).filter(Boolean);
    const [lat, lng, km = DEFAULT_KM] = bits.map(Number);
    if (bits.length < 2 || bits.length > 3 || !bits.every((b) => DECIMAL.test(b))
        || Math.abs(lat) > 90 || Math.abs(lng) > 180 || km <= 0 || km > 500) { bad = true; continue; }
    zones.push({ lat, lng, km });
  }
  return { zones, bad };
}

const rad = (d: number) => (d * Math.PI) / 180;
export function kmBetween(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const h = Math.sin(rad(bLat - aLat) / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(rad(bLng - aLng) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export const nearHome = (zones: Zone[], lat: number, lng: number) =>
  zones.some((z) => kmBetween(z.lat, z.lng, lat, lng) <= z.km);

/** Where a position came from. Only the last two were chosen by a person. */
export type Source = 'photo' | 'device' | 'typed' | 'found';
/** Anything not plainly chosen by hand gets the stricter rules — including a position that doesn't say. */
export const isAuto = (source: unknown) => source !== 'typed' && source !== 'found';

export type Why = 'invalid' | 'home' | 'config' | 'elsewhere' | 'unguarded' | 'name';
export type Verdict = { ok: true } | { ok: false; why: Why };

export type CountryOf = (lng: number, lat: number, prefer?: string[]) => string | null;
export type NearCountry = (lng: number, lat: number, codes: string[]) => boolean;

export interface VetOptions {
  zones: Zones;
  /** True for a position nobody chose by hand. */
  auto?: boolean;
  /**
   * The trip's countries (ISO alpha-2). Left out when there is no trip (a
   * picture on its own); an empty list means a trip whose countries couldn't
   * be told, and then nothing automatic qualifies.
   */
  countries?: string[];
  /** The country a point is in; passed in so this file stays free of map data. */
  countryOf: CountryOf;
  /** Whether a point is in or close to one of these countries, whatever else it is inside. */
  nearCountry: NearCountry;
}

const no = (why: Why): Verdict => ({ ok: false, why });

export function vetPosition(lat: number, lng: number, o: VetOptions): Verdict {
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return no('invalid');
  if (o.zones.bad) return no('config');
  if (nearHome(o.zones.zones, lat, lng)) return no('home');
  if (!o.zones.zones.length) {
    // In the home country, or close enough that the map's coarse outline can't say which side of the line it is on.
    if (o.nearCountry(lng, lat, HOME_COUNTRIES)) return no('unguarded');
    // At sea counts as unknown, and unknown is not good enough for a position nobody chose.
    if (o.auto && o.countryOf(lng, lat) == null) return no('unguarded');
  }
  if (o.auto && o.countries) {
    const country = o.countryOf(lng, lat, o.countries);
    if (!country || !o.countries.includes(country)) return no('elsewhere');
  }
  return { ok: true };
}

/** What to tell the person at the keyboard. Never says where home is. */
export const WHY: Record<Why, string> = {
  invalid: 'That isn’t a latitude and longitude.',
  home: 'That position is too close to home to go on the public map. Use the place the entry is about instead.',
  config: 'The HOME_ZONES setting can’t be read, so no position can be checked against it. Each circle is latitude, longitude, kilometres, and has to be in the US. Fix it, then try again.',
  elsewhere: 'That position isn’t in one of this trip’s countries, so it was left off. Find the place by name, or type its latitude and longitude.',
  unguarded: 'Positions in the US stay off the map until the HOME_ZONES setting says where home is. The place name can be saved without a position.',
  name: 'A place name can’t be a map link or a pair of coordinates. Give the place its name, and put the position in the latitude and longitude box.',
};
