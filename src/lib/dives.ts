/**
 * The diving figures, from src/data/dives.ts and the travel log's dived places.
 * Pure: the log is handed in, so it can be run and checked outside Astro.
 */
import { DIVES, type DivePlace, type DiveSite } from '../data/dives.ts';
import { COUNTRY_NAMES } from '../data/trip-meta.ts';

/** A place in visited.json, as far as this needs it. */
export interface LoggedDive { id: string; name: string; country: string; when?: string; dived?: boolean }

export interface Depth {
  site: string;
  ft: number;
  m: number;
  /** '' where the day of the dive isn't known. */
  year: string;
  place: DivePlace;
}

export interface DiveMetrics {
  /** Places with something to tell: the deepest recorded first, then the newest. */
  places: DivePlace[];
  /** Dived and in the travel log, with nothing written about the diving. Newest first. */
  logged: { name: string; country: string; when: string }[];
  /** Every recorded depth, deepest first. */
  depths: Depth[];
  placeCount: number;
  /** The United States among them: diving at home is still diving. */
  countries: number;
  /** Dives counted from the entries, so fewer than they have done. */
  writtenDives: number;
}

export const metres = (ft: number): number => Math.round(ft * 0.3048);

/** The deepest recorded site at a place, or null where no depth was written down. */
export const deepest = (p: DivePlace): (DiveSite & { ft: number }) | null =>
  p.sites.filter((s): s is DiveSite & { ft: number } => s.ft != null).sort((a, b) => b.ft - a.ft)[0] ?? null;

/** '' for a place with no date, which puts it after the dated ones. */
const last = (p: DivePlace) => p.when[p.when.length - 1] ?? '';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** 'YYYY', 'YYYY-MM' or 'YYYY-MM-DD' → "2008", "July 2012". */
const monthOf = (d: string) => (d.length > 4 ? `${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}` : d);
/** "2008 and July 2012". Days in the same month are one visit; a run from May into June is "May to June 2011". */
export function whenText(when: string[]): string {
  const months = [...new Set(when.map((w) => w.slice(0, 7)))];
  const out: string[] = [];
  for (let i = 0; i < months.length; i++) {
    const [a, b] = [months[i], months[i + 1]];
    // Both ends known to the day, in neighbouring months of one year: a single trip.
    const run = b && a.slice(0, 4) === b.slice(0, 4) && Number(b.slice(5)) - Number(a.slice(5)) === 1
      && when.some((w) => w.length === 10 && w.startsWith(a)) && when.some((w) => w.length === 10 && w.startsWith(b));
    if (run) { out.push(`${monthOf(a).split(' ')[0]} to ${monthOf(b)}`); i++; } else out.push(monthOf(a));
  }
  return out.length < 2 ? out.join('') : `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}`;
}

export const countryName = (code: string): string => COUNTRY_NAMES[code] ?? code;

export function diveMetrics(log: LoggedDive[]): DiveMetrics {
  const covered = new Set(DIVES.flatMap((p) => p.log));
  const logged = log
    .filter((l) => l.dived && !covered.has(l.id))
    .map((l) => ({ name: l.name, country: l.country, when: l.when ?? '' }))
    .sort((a, b) => b.when.localeCompare(a.when) || a.name.localeCompare(b.name));
  const places = [...DIVES].sort((a, b) =>
    (deepest(b)?.ft ?? 0) - (deepest(a)?.ft ?? 0) || last(b).localeCompare(last(a)) || a.name.localeCompare(b.name));
  const depths = DIVES
    .flatMap((place) => place.sites.flatMap((s) => (s.ft == null ? [] : [{
      site: s.name, ft: s.ft, m: metres(s.ft), year: (s.on ?? '').slice(0, 4), place,
    }])))
    .sort((a, b) => b.ft - a.ft || a.site.localeCompare(b.site));
  return {
    places,
    logged,
    depths,
    // The log can hold the same place twice, once a visit.
    placeCount: places.length + new Set(logged.map((l) => `${l.name}|${l.country}`)).size,
    countries: new Set([...places, ...logged].map((p) => p.country)).size,
    writtenDives: DIVES.reduce((n, p) => n + (p.dives ?? 0), 0),
  };
}

/** The foot of the depth chart: a round 30 ft below the deepest dive, never shallower than 120. */
export const chartFloor = (depths: Pick<Depth, 'ft'>[]): number =>
  Math.max(120, Math.ceil((Math.max(0, ...depths.map((d) => d.ft)) + 10) / 30) * 30);
