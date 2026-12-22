/**
 * The US State Department's travel advisories, for the globe's advisory switch.
 *
 * Read from travel.state.gov's own feed each time the site is built, so the map
 * is as current as the last deploy (and the legend says when the feed was
 * published). If the feed can't be reached, the last saved copy
 * (src/data/advisories-snapshot.json, refreshed every morning by a GitHub Action,
 * or by hand with `npm run advisories`) is
 * used instead, and the map says it's a saved copy.
 */
import { ISO3_TO_ISO2 } from '../data/iso3.ts';

export const FEED = 'https://travel.state.gov/_res/rss/TAsTWs.xml';

export type Level = 1 | 2 | 3 | 4;

export interface Advisory {
  /** ISO alpha-2 codes the advisory covers (French West Indies is four). Empty for a place drawn as a point. */
  codes: string[];
  /** Where to draw a place with no country shape of its own: Gaza, Kosovo. [lng, lat]. */
  at?: [number, number];
  name: string;
  level: Level;
  /** "Reconsider Travel", as the department words the level. */
  says: string;
  /** When this advisory was issued, YYYY-MM-DD. */
  issued: string;
  url: string;
}

export interface Advisories {
  /** When the feed itself was published, ISO date-time. */
  asOf: string;
  source: 'live' | 'snapshot';
  list: Advisory[];
}

/*
 * Advisories whose link names no ISO country: territories the department
 * advises on separately, and two pages with older addresses. Keyed by the code
 * in the link, or by the old page's name.
 */
const SPECIAL: Record<string, Pick<Advisory, 'codes' | 'at'>> = {
  xwb: { codes: ['PS'] },                       // The West Bank: the shape the world map calls Palestine
  xgz: { codes: [], at: [34.39, 31.42] },        // Gaza: too small to draw, so a dot
  xks: { codes: [], at: [20.9, 42.6] },          // Kosovo: no ISO number, so a dot (as on the trips map)
  xqx: { codes: ['BQ'] },                       // Saba and Sint Eustatius
  tonga: { codes: ['TO'] },
  'french-west-indies': { codes: ['GP', 'MQ', 'BL', 'MF'] },
};

const MONTHS: Record<string, string> = {
  Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06', Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12',
};

const text = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').trim();

/** The feed's items as advisories. Items it can't read, or can't place, are left out. */
export function parseFeed(xml: string): { asOf: string; list: Advisory[] } {
  const asOf = xml.match(/<dc:date>([^<]+)<\/dc:date>/)?.[1]?.trim() ?? new Date().toISOString();
  const list: Advisory[] = [];
  for (const [, item] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const title = text(item.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '');
    const url = text(item.match(/<link>([\s\S]*?)<\/link>/)?.[1] ?? '');
    const m = title.match(/^(.*?)\s+-\s+Level\s+([1-4]):\s*(.+)$/);
    if (!m || !url.startsWith('https://travel.state.gov/')) continue;
    const name = m[1].replace(/\s+Travel Advisory$/i, '').trim();
    const key = url.match(/destination\.([a-z0-9-]+)\.html/)?.[1] ?? url.match(/\/([a-z0-9-]+)-travel-advisory\.html/)?.[1] ?? '';
    const iso2 = ISO3_TO_ISO2[key.toUpperCase()];
    const place = SPECIAL[key] ?? (iso2 ? { codes: [iso2] } : null);
    if (!place) continue;
    const d = item.match(/<pubDate>\s*\w+,\s*(\d{1,2})\s+(\w{3})\s+(\d{4})/);
    const issued = d && MONTHS[d[2]] ? `${d[3]}-${MONTHS[d[2]]}-${d[1].padStart(2, '0')}` : '';
    list.push({ ...place, name, level: Number(m[2]) as Level, says: m[3].trim(), issued, url });
  }
  // A place listed twice (one under an old address) keeps its most recent advisory.
  const latest = new Map<string, Advisory>();
  for (const a of list) {
    const key = a.codes.join(',') || a.name;
    const had = latest.get(key);
    if (!had || a.issued > had.issued) latest.set(key, a);
  }
  return { asOf, list: [...latest.values()] };
}

/** The live feed, or null if it can't be had within `ms`. */
export async function fetchFeed(ms = 10_000): Promise<{ asOf: string; list: Advisory[] } | null> {
  try {
    const res = await fetch(FEED, { signal: AbortSignal.timeout(ms), headers: { 'user-agent': 'cleatusandthewestvirginian.com map' } });
    if (!res.ok) return null;
    const parsed = parseFeed(await res.text());
    // A feed that suddenly lists almost nothing is a broken feed, not a peaceful world.
    return parsed.list.length >= 100 ? parsed : null;
  } catch {
    return null;
  }
}
