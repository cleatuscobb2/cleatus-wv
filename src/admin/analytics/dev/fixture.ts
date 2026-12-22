// A generated, anonymised sample dataset for building the analytics page under `astro dev`.
// Nothing here is copied from real readers. It runs in the browser, so it reads no files.
import type { Days, Sel } from '../selection.ts';
import type { AnalyticsData, PageDetail, PageRow, Series, VercelResult } from '../types.ts';
import type { Source } from '../data.ts';
import { bucketSeries } from '../../series.ts';

export const FIXTURE_MARKER = 'cleatus-analytics-fixture';
type Opts = { end?: string; variant?: 'full' | 'empty' };
type Row = { key: string; value: number };

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SEED = 20261222;

/** Splits a whole number by shares so the parts add up exactly (largest remainder). */
function split(total: number, shares: readonly number[]): number[] {
  const sum = shares.reduce((a, b) => a + b, 0) || 1;
  const exact = shares.map((s) => (total * s) / sum);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => ({ i, r: e - Math.floor(e) })).sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; left > 0; k++, left--) out[order[k % order.length].i]++;
  return out;
}
const zipf = (n: number, power = 0.9) => Array.from({ length: n }, (_, i) => 1 / Math.pow(i + 1, power));
const sumOf = (a: number[]) => a.reduce((x, y) => x + y, 0);
const rows = (keys: string[], values: number[]): Row[] =>
  keys.map((key, i) => ({ key, value: values[i] })).filter((r) => r.value > 0).sort((a, b) => b.value - a.value);

// ---- the constants -----------------------------------------------------------------

const COUNTRIES: [string, number][] = [['US', .41], ['GB', .12], ['DE', .08], ['CA', .07], ['AU', .06], ['PK', .05], ['VN', .05],
  ['FR', .04], ['NL', .03], ['IN', .03], ['JP', .02], ['NZ', .02], ['BR', .01], ['XX', .01]];
// cc, region, city, lat, lng, weight inside the country
const CITIES: [string, string, string, number, number, number][] = [
  ['US', 'CA', 'San Francisco', 37.77, -122.42, 5], ['US', 'NY', 'New York', 40.71, -74.01, 4], ['US', 'WA', 'Seattle', 47.61, -122.33, 3],
  ['US', 'TX', 'Austin', 30.27, -97.74, 2], ['US', 'CO', 'Denver', 39.74, -104.99, 2], ['US', 'OR', 'Portland', 45.52, -122.68, 2],
  ['US', 'MA', 'Boston', 42.36, -71.06, 2], ['GB', 'ENG', 'London', 51.51, -0.13, 5], ['GB', 'ENG', 'Manchester', 53.48, -2.24, 2],
  ['DE', 'NW', 'Düsseldorf', 51.23, 6.78, 3], ['DE', 'BE', 'Berlin', 52.52, 13.4, 3], ['CA', 'ON', 'Toronto', 43.65, -79.38, 4],
  ['CA', 'BC', 'Vancouver', 49.28, -123.12, 3], ['AU', 'NSW', 'Sydney', -33.87, 151.21, 4], ['AU', 'VIC', 'Melbourne', -37.81, 144.96, 3],
  ['PK', 'GB', 'Skardu', 35.3, 75.63, 3], ['PK', 'PB', 'Lahore', 31.55, 74.34, 3], ['PK', 'IS', 'Islamabad', 33.69, 73.05, 2],
  ['VN', 'HN', 'Hanoi', 21.03, 105.85, 4], ['VN', 'SG', 'Ho Chi Minh City', 10.82, 106.63, 3], ['FR', 'IDF', 'Paris', 48.86, 2.35, 4],
  ['NL', 'NH', 'Amsterdam', 52.37, 4.9, 4], ['IN', 'MH', 'Mumbai', 19.08, 72.88, 4], ['JP', 'TK', 'Tokyo', 35.68, 139.69, 4],
  ['NZ', 'AUK', 'Auckland', -36.85, 174.76, 4], ['BR', 'SP', 'São Paulo', -23.55, -46.63, 4],
];
const LONG_HOST = 'weekly-roundup-of-slow-and-long-travel-writing.the-long-way-round.example.org';
const REFERRERS: [string, number][] = [['(direct)', .52], ['google.com', .18], ['instagram.com', .09], ['facebook.com', .06], ['l.facebook.com', .03],
  ['bing.com', .03], ['duckduckgo.com', .02], ['reddit.com', .02], ['t.co', .02], [LONG_HOST, .03]];
const DEVICES: [string, string, number, number][] = [['Phone', 'phone', .62, 48], ['Computer', 'desktop', .31, 96], ['Tablet', 'tablet', .07, 71]];
const BROWSERS: [string, number][] = [['Safari', .41], ['Chrome', .38], ['Firefox', .07], ['Edge', .06], ['Samsung Internet', .05], ['Other', .03]];
const SYSTEMS: [string, number][] = [['iOS', .45], ['Android', .2], ['Windows', .17], ['macOS', .14], ['Linux', .02], ['Other', .02]];
const LANGS: [string, number][] = [['en', .78], ['de', .07], ['fr', .04], ['vi', .04], ['ur', .03], ['ja', .02], ['nl', .02]];
const SCREENS = ['390x844', '393x852', '414x896', '360x800', '1920x1080', '1440x900', '1536x864', '820x1180'];

// Real entries (frontmatter titles) and their trips' short titles, copied once so the browser reads no files.
const TRIPS: Record<string, string> = {
  k2pakistanseasia2024: 'K2 & SE Asia', 'vietnam-here-we-ngo': 'Vietnam..athon', 'japan-2022': 'Japan',
  'nepal-tibet-india-golden-triangle-2015': 'Nepal, Tibet & India', patagoniaspectacular2015: 'Patagonia', 'africa-and-egypt-2018': 'Africa & Egypt',
};
const ENTRIES: [string, string, string][] = [
  ['k2pakistanseasia2024', 'day-1-turning-50-in-the-karakorum', 'Day 1 Turning 50 in the Karakorum'],
  ['k2pakistanseasia2024', 'day-10-the-beautiful-hushe-valley', 'Day 10 The beautiful Hushe valley'],
  ['k2pakistanseasia2024', 'crumbling-roads-askole-10k', 'Crumbling roads (Askole 10k)'],
  ['k2pakistanseasia2024', 'bangkok-and-a-singapore-layover', 'Bangkok and a Singapore layover'],
  ['k2pakistanseasia2024', 'a-flight-u-turn-in-skardu-valley-a-stomach-virus-and-kittens', 'A flight u-turn in Skardu valley, a stomach virus, and kittens'],
  ['vietnam-here-we-ngo', 'preparing-for-the-adventures', 'Preparing for the Adventures'],
  ['japan-2022', 'all-food-122822', 'All the food in Tokyo (and drink)! 12/27/22'],
  ['japan-2022', 'first-onsen-and-kyoto-122922', 'First onsen and Kyoto 12/29/22'],
  ['japan-2022', 'fuji-and-hakone-122822', 'Fuji and Hakone 12/28/22'],
  ['japan-2022', 'new-years-eve-in-osaka-123122', "New Year's Eve in Osaka 12/31/22"],
  ['nepal-tibet-india-golden-triangle-2015', 'annapurna-done-happy-early-bday-to-me', 'Annapurna done! Happy early bday to me! 12/16'],
  ['nepal-tibet-india-golden-triangle-2015', 'bday-in-pokhara-1217', 'Bday in Pokhara 12/17'],
  ['nepal-tibet-india-golden-triangle-2015', 'and-we-off-1127', "And we're off! 11/27"],
  ['patagoniaspectacular2015', 'a-gnar-day-10-km1222', 'A gnar day (10 km)12/22'],
  ['patagoniaspectacular2015', 'feliz-ano-nuevo-desde-patagonia-1231', 'Feliz Año Nuevo de Patagonia! 12/31'],
  ['patagoniaspectacular2015', 'it-at-fitz-roy-kinda-morning-1230', "It's at Fitz Roy kinda morning (17km, 36 miles total hike) 12/30"],
  ['patagoniaspectacular2015', 'glacier-grande-and-laguna-torre-from-el', 'Glacier Grande and Laguna Torre in Los Glaciares Nacional Park (12km) 12/28'],
  ['africa-and-egypt-2018', 'a-bitch-of-travel-day-to-paradise-with', 'A bitch of a travel day to paradise with kitten 10/21/18'],
];
const LONG_TITLE_PATH = '/fixture/long-title/';
const LONG_TITLE = 'A very long title that runs on well past a hundred characters so the wrapping and clipping of reader-facing text can be checked on a phone';
const TITLES: Record<string, string> = { '/': 'Cleatus & the West Virginian', '/map/': 'Map', '/trips/': 'Trips', '/search/': 'Search', '/archive/': 'Archive', '/about/': 'About', [LONG_TITLE_PATH]: LONG_TITLE };
const TRIP_OF: Record<string, string> = {};
const entryPath = (e: [string, string, string]) => `/${e[0]}/${e[1]}/`;
for (const e of ENTRIES) { TITLES[entryPath(e)] = e[2]; TRIP_OF[entryPath(e)] = TRIPS[e[0]]; }
// In popularity order (Zipf shares follow this order).
const PAGES: string[] = [
  '/', entryPath(ENTRIES[0]), '/map/', entryPath(ENTRIES[8]), '/trips/', entryPath(ENTRIES[13]), entryPath(ENTRIES[1]), entryPath(ENTRIES[10]),
  entryPath(ENTRIES[6]), '/about/', entryPath(ENTRIES[15]), entryPath(ENTRIES[4]), entryPath(ENTRIES[7]), '/archive/', entryPath(ENTRIES[2]),
  entryPath(ENTRIES[9]), '/search/', entryPath(ENTRIES[5]), entryPath(ENTRIES[11]), LONG_TITLE_PATH, entryPath(ENTRIES[3]), entryPath(ENTRIES[14]),
  entryPath(ENTRIES[12]), entryPath(ENTRIES[16]), entryPath(ENTRIES[17]),
];
const PAGE_SHARES = zipf(PAGES.length);

// ---- the daily core -----------------------------------------------------------------

interface Core {
  dates: string[]; views: number[]; visitors: number[];
  country: number[][]; referrer: number[][]; page: number[][]; // entity index -> per-day views
}
const coreCache = new Map<string, Core>();

function todayLA(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles' }).format(new Date());
}
function dateList(end: string, n: number): string[] {
  const t0 = new Date(end + 'T12:00:00Z').getTime();
  return Array.from({ length: n }, (_, i) => new Date(t0 - (n - 1 - i) * 86400000).toISOString().slice(0, 10));
}
const dow = (day: string) => new Date(day + 'T12:00:00Z').getUTCDay();

function coreOf(days: number, end: string, variant: 'full' | 'empty'): Core {
  const key = `${days}|${end}|${variant}`;
  const hit = coreCache.get(key);
  if (hit) return hit;
  const rnd = mulberry32(SEED);
  const dates = dateList(end, days);
  const views = dates.map((d, i) => {
    let v = 80;
    if (dow(d) === 0 || dow(d) === 6) v *= 1.2;
    const j = i - (days - 10);
    if (j >= 0) v *= 1 + 0.6 * Math.min(1, j / 9);
    if (i === Math.floor(days / 2)) v *= 3;
    v *= 0.85 + rnd() * 0.3;
    return variant === 'empty' ? 0 : Math.round(v);
  });
  const visitors = views.map((v) => Math.round(0.58 * v));
  const country = COUNTRIES.map(() => [] as number[]);
  const referrer = REFERRERS.map(() => [] as number[]);
  const page = PAGES.map(() => [] as number[]);
  for (const v of views) {
    split(v, COUNTRIES.map((c) => c[1])).forEach((x, i) => country[i].push(x));
    split(v, REFERRERS.map((r) => r[1])).forEach((x, i) => referrer[i].push(x));
    split(v, PAGE_SHARES).forEach((x, i) => page[i].push(x));
  }
  const core = { dates, views, visitors, country, referrer, page };
  coreCache.set(key, core);
  return core;
}
const optsOf = (o?: Opts) => ({ end: o?.end ?? todayLA(), variant: o?.variant ?? 'full' });

// ---- overview -----------------------------------------------------------------------

function hoursGrid(total: number): number[][] {
  const w: number[] = [];
  for (let d = 0; d < 7; d++) {
    const weekend = d === 0 || d === 6;
    for (let h = 0; h < 24; h++) {
      let x: number;
      if (h >= 2 && h <= 4) x = weekend ? 0.3 : 0;
      else if (h <= 1) x = 1;
      else if (h <= 8) x = weekend ? 2 : 1.5;
      else if (weekend) x = h >= 9 && h <= 12 ? 10 : h <= 22 ? 5 : 2;
      else x = h >= 19 && h <= 22 ? 10 : h <= 18 ? 4 : 4;
      w.push(x);
    }
  }
  const flat = split(total, w);
  return Array.from({ length: 7 }, (_, d) => flat.slice(d * 24, d * 24 + 24));
}

const INSIGHTS: AnalyticsData['insights'] = [
  { tone: 'fix', title: 'Two pages feel slow on phones', detail: 'More than a third of readers wait a long time for the main picture on these pages.', path: '/fixture/long-title/' },
  { tone: 'good', title: 'Readers stay on this entry', detail: 'Most readers who open it scroll more than halfway down.', path: entryPath(ENTRIES[0]) },
  { tone: 'idea', title: 'Link the Japan entries to each other', detail: 'Readers who finish one rarely open the next.', path: entryPath(ENTRIES[8]) },
  { tone: 'idea', title: 'Add a short note about searching', detail: 'Several searches find nothing. A line on the search page could say what is written about.' },
];

function buildOverview(days: Days, o: { end: string; variant: 'full' | 'empty' }): AnalyticsData {
  const c = coreOf(days, o.end, o.variant);
  const rnd = mulberry32(SEED + 1);
  const views = sumOf(c.views);
  const visitors = sumOf(c.visitors);
  const full = views > 0;
  const prev = (n: number) => Math.round(n * 0.85);
  const first = c.dates[0];

  const countries = rows(COUNTRIES.map((x) => x[0]), c.country.map(sumOf));
  const ccViews = new Map(countries.map((r) => [r.key, r.value]));
  const cities = CITIES.map(([cc, region, city, lat, lng, w]) => {
    const wsum = sumOf(CITIES.filter((x) => x[0] === cc).map((x) => x[5]));
    return { cc, region, city, lat, lng, value: Math.floor(((ccViews.get(cc) ?? 0) * 0.7 * w) / wsum) };
  }).filter((x) => x.value > 0).sort((a, b) => b.value - a.value);
  const referrers = rows(REFERRERS.map((x) => x[0]), c.referrer.map(sumOf));
  const pageViews = c.page.map(sumOf);

  const landingSplit = split(Math.round(views * 0.4), PAGE_SHARES.map((x, i) => x * (i === 0 ? 1.6 : 1)));
  const landingPages = rows(PAGES, landingSplit);
  const landings = sumOf(landingSplit);

  const journeys: AnalyticsData['journeys'] = [];
  const seen = new Set<string>();
  while (full && journeys.length < 30) {
    const a = Math.floor(Math.pow(rnd(), 1.6) * PAGES.length), b = Math.floor(Math.pow(rnd(), 1.3) * PAGES.length);
    if (a === b || seen.has(`${a}>${b}`)) continue;
    seen.add(`${a}>${b}`);
    journeys.push({ from: PAGES[a], to: PAGES[b], value: Math.max(1, Math.round(pageViews[a] * (0.02 + rnd() * 0.1))) });
  }
  journeys.sort((x, y) => y.value - x.value);
  const onward = new Map<string, number>();
  for (const j of journeys) onward.set(j.from, (onward.get(j.from) ?? 0) + j.value);

  const pages: PageRow[] = [];
  const spark: Record<string, number[]> = {};
  PAGES.forEach((path, i) => {
    const v = pageViews[i];
    if (v <= 0) return;
    const measured = Math.round(v * (0.75 + rnd() * 0.15));
    const avgSecs = 30 + Math.round(rnd() * 100);
    const out = onward.get(path) ?? 0;
    const poor = path === LONG_TITLE_PATH || path === '/map/';
    const grades = (poorShare: number) => {
      const p = Math.ceil(measured * poorShare);
      const o2 = Math.round(measured * 0.15);
      return { g: Math.max(0, measured - p - o2), o: o2, p };
    };
    const depth = Math.round(70 - rnd() * 20);
    pages.push({
      path, views: v, prevViews: prev(v), measured, secs: measured * avgSecs, avgSecs,
      depth: { 25: depth + 20, 50: depth, 75: Math.round(depth * 0.7), 90: Math.round(depth * 0.5), 100: Math.round(depth * 0.35) },
      stay: { 10: 85, 30: 60, 60: 40, 180: 20, 600: 6 },
      clicks: Math.round(measured * 0.4), dead: Math.round(measured * 0.02), rage: Math.round(measured * 0.004),
      landings: landingSplit[i], onward: out, leftPct: v ? Math.max(0, Math.round((1 - out / v) * 100)) : 0,
      speed: { lcp: grades(poor ? 0.38 : 0.05), cls: grades(0.03), inp: grades(0.04) },
    });
    spark[path] = bucketSeries(c.page[i], 30);
  });
  pages.sort((a, b) => b.views - a.views);

  const countryPages: AnalyticsData['countryPages'] = {};
  countries.forEach((r, k) => {
    const order = PAGES.map((_, i) => PAGES[(i + k * 3) % PAGES.length]).slice(0, 12);
    countryPages[r.key] = rows(order, split(r.value, zipf(order.length)));
  });
  const referrerLandings: AnalyticsData['referrerLandings'] = {};
  referrers.forEach((r, k) => {
    const order = PAGES.map((_, i) => PAGES[(i + k * 2) % PAGES.length]).slice(0, 12);
    referrerLandings[r.key] = rows(order, split(r.value, zipf(order.length)));
  });

  const byShare = (list: readonly [string, number][], total = views) => rows(list.map((x) => x[0]), split(total, list.map((x) => x[1])));
  const devVals = split(views, DEVICES.map((d) => d[2]));
  const returning = Math.round(visitors * 0.4);
  const GAPS = ['1', '2-7', '8-30', '31-90', '91+'], VISITS = ['1', '2', '3-5', '6-10', '11+'];

  const searches: AnalyticsData['searches'] = full ? [
    { q: 'vietnam', value: 12, zero: 4 }, { q: 'packing list', value: 6, zero: 2 }, { q: "beth's visa", value: 3, zero: 1 },
    { q: 'k2', value: 9, zero: 0 }, { q: 'skardu', value: 7, zero: 0 }, { q: 'japan', value: 6, zero: 0 }, { q: 'onsen', value: 5, zero: 0 },
    { q: 'patagonia', value: 5, zero: 0 }, { q: 'kittens', value: 4, zero: 0 }, { q: 'visa', value: 3, zero: 0 }, { q: 'hushe', value: 3, zero: 0 },
    { q: 'fitz roy', value: 2, zero: 0 }, { q: 'annapurna', value: 2, zero: 0 }, { q: 'laguna torre', value: 1, zero: 0 }, { q: 'osaka', value: 1, zero: 0 },
  ] : [];

  return {
    days: c.dates.map((day, i) => ({ day, views: c.views[i], visitors: c.visitors[i] })),
    views, visitors, prevViews: prev(views), prevVisitors: prev(visitors),
    firstDay: full ? first : null, measuredSince: full ? first : null,
    landings, pagesPerVisit: landings ? Math.round((views / landings) * 10) / 10 : 0,
    avgSecs: full ? 64 : 0, returning: full ? returning : 0, fresh: full ? visitors - returning : 0,
    countries, cities, countryPages, referrers, referrerLandings, landingPages,
    utm: full ? rows(['newsletter|december', 'instagram|bio'], [Math.round(views * 0.04), Math.round(views * 0.03)]) : [],
    devices: rows(DEVICES.map((d) => d[0]), devVals),
    browsers: byShare(BROWSERS), systems: byShare(SYSTEMS),
    widths: DEVICES.map((d, i) => ({ key: d[1], value: devVals[i], avgSecs: d[3] })).filter((w) => w.value > 0).sort((a, b) => b.value - a.value),
    screens: byShare(SCREENS.map((s, i) => [s, 1 / (i + 1.5)] as [string, number])),
    languages: byShare(LANGS), colorScheme: byShare([['dark', .58], ['light', .42]]),
    gaps: rows(GAPS, split(full ? returning : 0, [.3, .3, .2, .12, .08])),
    visitCounts: rows(VISITS, split(visitors, [.55, .2, .15, .07, .03])),
    hours: hoursGrid(views), journeys, searches, pages,
    spark, insights: full ? INSIGHTS : [], titles: TITLES, tripOf: TRIP_OF, entryCount: 214, fixture: FIXTURE_MARKER,
  };
}

export function makeOverview(days: Days, opts?: Opts): AnalyticsData {
  return buildOverview(days, optsOf(opts));
}

// ---- one page -----------------------------------------------------------------------

function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function makePage(path: string, days: Days, opts?: Opts): PageDetail {
  const o = optsOf(opts);
  const c = coreOf(days, o.end, o.variant);
  const idx = PAGES.indexOf(path);
  const views = idx < 0 ? 0 : sumOf(c.page[idx]);
  if (views === 0) return { path, views: 0, countries: [], cities: [], referrers: [], widths: [], cameFrom: [], targets: [], heat: { phone: [], tablet: [], desktop: [] } };
  const rnd = mulberry32(SEED ^ hashOf(path));
  const countries = rows(COUNTRIES.map((x) => x[0]), split(views, COUNTRIES.map((x) => x[1])));
  const cities: Row[] = [];
  for (const r of countries) {
    const list = CITIES.filter((x) => x[0] === r.key);
    const wsum = sumOf(list.map((x) => x[5]));
    for (const x of list) cities.push({ key: `${x[2]}, ${x[0]}`, value: Math.floor((r.value * 0.7 * x[5]) / wsum) });
  }
  const ov = buildOverview(days, o);
  const kinds = ['link', 'out', 'ui', 'photo', 'map', 'dead'];
  const labels = ['Next entry', 'Trip index', 'Map', 'Photo of the ridge', 'Share', 'Instagram', 'Menu', 'Back to top', 'Old link', 'Photo of the pass'];
  const targets = labels.map((label, i) => ({ kind: kinds[i % kinds.length], label, value: Math.max(1, Math.round((views / 8) / (i + 1))) }));
  const heat: PageDetail['heat'] = {};
  for (const cls of ['phone', 'tablet', 'desktop']) {
    const spots = Array.from({ length: 4 }, () => ({ x: 3 + Math.floor(rnd() * 44), y: 5 + Math.floor(rnd() * 90) }));
    const want = 60 + Math.floor(rnd() * 141);
    const cells = new Map<string, { x: number; y: number; n: number }>();
    for (let tries = 0; cells.size < want && tries < 5000; tries++) {
      const s = spots[Math.floor(rnd() * 4)];
      const x = Math.max(0, Math.min(49, s.x + Math.round((rnd() - 0.5) * 10)));
      const y = Math.max(0, Math.min(99, s.y + Math.round((rnd() - 0.5) * 12)));
      const k = `${x}:${y}`;
      const hit = cells.get(k);
      if (hit) hit.n++; else cells.set(k, { x, y, n: 1 });
    }
    heat[cls] = [...cells.values()];
  }
  return {
    path, views, countries, cities: cities.filter((x) => x.value > 0).sort((a, b) => b.value - a.value).slice(0, 20),
    referrers: rows(REFERRERS.map((x) => x[0]), split(views, REFERRERS.map((x) => x[1]))),
    widths: rows(DEVICES.map((d) => d[1]), split(views, DEVICES.map((d) => d[2]))),
    cameFrom: ov.journeys.filter((j) => j.to === path).map((j) => ({ key: j.from, value: Math.min(j.value, views) })),
    targets, heat,
  };
}

// ---- a series, vercel, and the source ---------------------------------------------------

export function makeSeries(sel: Sel, days: Days, opts?: Opts): Series {
  const o = optsOf(opts);
  const c = coreOf(days, o.end, o.variant);
  let per: number[] | undefined;
  if (sel.kind === 'country') per = c.country[COUNTRIES.findIndex((x) => x[0] === sel.key)];
  else if (sel.kind === 'source') per = c.referrer[REFERRERS.findIndex((x) => x[0] === sel.key)];
  else per = c.page[PAGES.indexOf(sel.key)];
  const values = per ?? c.dates.map(() => 0);
  const views = sumOf(values);
  return { kind: sel.kind, key: sel.key, days: c.dates.map((day, i) => ({ day, views: values[i] })), views, prevViews: Math.round(views * 0.85) };
}

export function makeVercel(days: Days, opts?: Opts): VercelResult {
  const n = Math.min(days, 30);
  const full = makeOverview(days, opts);
  const ov = n === days ? full : makeOverview(n as Days, opts);
  const scale = (r: Row[]) => r.map((x) => ({ key: x.key, value: Math.round(x.value * 0.92) })).filter((x) => x.value > 0);
  return {
    status: 'ok', days: n,
    series: full.days.slice(-n).map((d) => ({ day: d.day, views: Math.round(d.views * 0.92), visitors: Math.round(d.visitors * 0.92) })),
    countries: scale(ov.countries), pages: scale(ov.pages.map((p) => ({ key: p.path, value: p.views }))), referrers: scale(ov.referrers),
    browsers: scale(ov.browsers), systems: scale(ov.systems), devices: scale(ov.devices),
  };
}

const later = <T>(f: () => T): Promise<T> => new Promise((ok, no) => setTimeout(() => { try { ok(f()); } catch (e) { no(e); } }, 300));

export function fixtureSource(variant: 'full' | 'empty' | 'error'): Source {
  const opts: Opts = { variant: variant === 'empty' ? 'empty' : 'full' };
  return {
    overview: (d) => later(() => {
      if (variant === 'error') throw new Error('Sample error for building the error state.');
      return makeOverview(d, opts);
    }),
    page: (p, d) => later(() => makePage(p, d, opts)),
    series: (s, d) => later(() => makeSeries(s, d, opts)),
    vercel: (d) => later(() => makeVercel(d, opts)),
  };
}
