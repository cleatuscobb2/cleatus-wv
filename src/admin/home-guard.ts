/**
 * Home never goes on the public map: the server's side of it.
 *
 * Reads where home is, knows which country a point is in, and applies the
 * rules in ./home-zones.ts. Every route that writes a position calls this:
 * the entry and picture saves, the photo positions that go to _coords.json,
 * the hand-added map places, and POST /api/admin/position, which the editors
 * ask before they use a position or tell any outside service about it.
 *
 * Where home is comes from HOME_ZONES. On the laptop, where there are no
 * Vercel settings, it falls back to the homes already listed in the private
 * Instagram folder beside the repository (scripts/instagram.ts keeps them
 * there for the same reason). Neither is ever written into this repository,
 * logged, or sent anywhere.
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env, HOSTED } from './mode.ts';
import { countryOf, nearCountry } from '../lib/country-at.ts';
import { looksLikePosition } from '../lib/latlng.ts';
import { HOME_COUNTRIES, WHY, isAuto, vetPosition, zonesFrom, type Verdict, type Zones } from './home-zones.ts';

/** The laptop's own list of homes, as a HOME_ZONES value. Undefined when there isn't one. */
function localSetting(): string | undefined {
  // Beside the repository, wherever the server happened to be started from.
  const beside = ['.', fileURLToPath(new URL('../..', import.meta.url))].map((root) => resolve(root, '../cleatus-wv-instagram'));
  const file = (process.env.IG_WORK ? [process.env.IG_WORK] : beside).map((dir) => resolve(dir, 'config.json')).find((f) => existsSync(f));
  if (!file) return undefined;
  try {
    const homes = (JSON.parse(readFileSync(file, 'utf8')) as { homes?: { lat?: unknown; lng?: unknown; km?: unknown }[] }).homes;
    if (homes == null || (Array.isArray(homes) && !homes.length)) return undefined;
    // Every home has to be there in full: one that can't be read would go unguarded without a word.
    if (!Array.isArray(homes) || homes.some((h) => h == null || typeof h !== 'object' || h.lat == null || h.lng == null)) return 'unreadable';
    return homes.map((h) => [h.lat, h.lng, h.km].filter((x) => x != null).join(',')).join(';');
  } catch {
    return 'unreadable'; // there, but not readable: refuse rather than guess
  }
}

let cached: { key: string; zones: Zones } | null = null;

export function homeZones(): Zones {
  const raw = env('HOME_ZONES') ?? (HOSTED ? undefined : localSetting());
  const key = raw ?? '';
  if (cached?.key === key) return cached.zones;
  const zones = zonesFrom(raw);
  // A circle outside the home country is almost always latitude and longitude the wrong way round,
  // and would guard the wrong place without a word. Better to refuse everything until it is fixed.
  if (zones.zones.some((z) => !nearCountry(z.lng, z.lat, HOME_COUNTRIES))) zones.bad = true;
  cached = { key, zones };
  return zones;
}

export interface CheckOptions {
  /** Where the position came from; anything but "typed" or "found" gets the stricter rules. */
  source?: unknown;
  /** The trip's countries; see VetOptions. */
  countries?: string[];
}

export function checkPosition(lat: number, lng: number, o: CheckOptions = {}): Verdict {
  return vetPosition(lat, lng, { zones: homeZones(), auto: isAuto(o.source), countries: o.countries, countryOf, nearCountry });
}

/** Thrown for a position that may not be saved. The message is safe to show: it never says where home is. */
export class HomeRefusal extends Error {}

type Loc = { name?: unknown; lat?: unknown; lng?: unknown; source?: unknown } | null | undefined;
const blank = (x: unknown) => x == null || x === '';
const r4 = (x: unknown) => Math.round(Number(x) * 1e4) / 1e4;

/**
 * A location about to be saved: returns it untouched, or throws HomeRefusal
 * with the reason. `was` is the location already in the file; a position this
 * save didn't change is let through, or one old pin would block every later
 * edit to its entry.
 *
 * The name is published exactly as typed, so it can't be a position in
 * disguise: coordinates or a map link saved as the name would put on the page
 * the very thing the rest of this keeps off it.
 */
export function homeSafe<T>(location: T, o: CheckOptions & { was?: Loc } = {}): T {
  const v = location as Loc;
  if (v == null) return location;
  const was = o.was;
  if (typeof v.name === 'string' && v.name.trim() !== (typeof was?.name === 'string' ? was.name.trim() : null) && looksLikePosition(v.name)) {
    throw new HomeRefusal(WHY.name);
  }
  if (blank(v.lat) || blank(v.lng)) return location;
  if (was && !blank(was.lat) && !blank(was.lng) && r4(was.lat) === r4(v.lat) && r4(was.lng) === r4(v.lng)) return location;
  const verdict = checkPosition(Number(v.lat), Number(v.lng), { source: o.source ?? v.source, countries: o.countries });
  if (!verdict.ok) throw new HomeRefusal(WHY[verdict.why]);
  return location;
}

/** The same for the stops on the way to an entry's place, each on its own. `was` is the list already in the file. */
export function stopsSafe<T>(stops: T, o: Omit<CheckOptions, 'source'> & { was?: readonly { name: string; lat: number; lng: number }[] } = {}): T {
  if (!Array.isArray(stops)) return stops;
  for (const s of stops as Loc[]) {
    const was = o.was?.find((w) => s != null && !blank(s.lat) && !blank(s.lng) && r4(w.lat) === r4(s.lat) && r4(w.lng) === r4(s.lng));
    homeSafe(s, { countries: o.countries, was });
  }
  return stops;
}
