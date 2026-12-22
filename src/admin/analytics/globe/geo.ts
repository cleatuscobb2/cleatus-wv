// The globe's dots: one per counted city, and one at a country's middle for the views
// whose city isn't known. Pure, so it is tested without a map.
import { countryName } from '../format.ts';
import type { City, PageDetail, Row } from '../types.ts';

export type Centroids = Record<string, [number, number]>; // alpha-2 -> [lng, lat]
export interface Dot { cc: string; kind: 'city' | 'country'; label: string; place: string; value: number; lng: number; lat: number }

/** Where the globe starts, and the setting that lets one finger scroll the page past it. */
export const GLOBE: { center: [number, number]; zoom: number; cooperativeGestures: true } = {
  center: [-30, 25], zoom: 1.3, cooperativeGestures: true,
};

/**
 * The starting zoom for a frame of w × h px: GLOBE.zoom, or less where the frame is too small
 * for the whole globe (a phone). At GLOBE.zoom the globe is about 380px across, doubling per
 * zoom step; keep it within 90% of the frame's shorter side.
 */
export function fitZoom(w: number, h: number): number {
  const side = Math.min(w, h);
  if (!(side > 0)) return GLOBE.zoom;
  return Math.min(GLOBE.zoom, GLOBE.zoom + Math.log2((0.9 * side) / 380));
}

const counted = (n: number) => Number.isFinite(n) && n > 0;

function cityDot(c: City, value: number): Dot {
  return { cc: c.cc, kind: 'city', label: c.region ? `${c.city}, ${c.region}` : c.city, place: countryName(c.cc), value, lng: c.lng, lat: c.lat };
}

/** Each country's views beyond its plotted cities, at the country's middle. */
function countryDots(countries: Row[], placed: Map<string, number>, centroids: Centroids): Dot[] {
  const out: Dot[] = [];
  for (const r of countries) {
    const rest = r.value - (placed.get(r.key) ?? 0);
    const at = centroids[r.key];
    if (!counted(rest) || !at) continue;
    out.push({ cc: r.key, kind: 'country', label: countryName(r.key), place: 'City not known', value: rest, lng: at[0], lat: at[1] });
  }
  return out;
}

// Biggest first, so the small dots are drawn on top and stay hoverable.
const bySize = (a: Dot, b: Dot) => b.value - a.value;

export function siteDots(cities: City[], countries: Row[], centroids: Centroids): Dot[] {
  const placed = new Map<string, number>();
  const dots: Dot[] = [];
  for (const c of cities) {
    if (!counted(c.value) || !Number.isFinite(c.lat) || !Number.isFinite(c.lng)) continue;
    dots.push(cityDot(c, c.value));
    placed.set(c.cc, (placed.get(c.cc) ?? 0) + c.value);
  }
  return [...dots, ...countryDots(countries, placed, centroids)].sort(bySize);
}

/**
 * One page's readers. The page counts cities as "City, CC"; each is placed with
 * the site's coordinates for that city, and a city the site has no coordinates
 * for counts toward its country's dot.
 */
export function pageDots(detail: Pick<PageDetail, 'countries' | 'cities'>, cities: City[], centroids: Centroids): Dot[] {
  const known = new Map<string, City>();
  for (const c of cities) if (Number.isFinite(c.lat) && Number.isFinite(c.lng)) known.set(`${c.city}|${c.cc}`, c);
  const placed = new Map<string, number>();
  const dots: Dot[] = [];
  for (const r of detail.cities) {
    const i = r.key.lastIndexOf(', ');
    if (i < 0 || !counted(r.value)) continue;
    const c = known.get(`${r.key.slice(0, i)}|${r.key.slice(i + 2)}`);
    if (!c) continue;
    dots.push(cityDot(c, r.value));
    placed.set(c.cc, (placed.get(c.cc) ?? 0) + r.value);
  }
  return [...dots, ...countryDots(detail.countries, placed, centroids)].sort(bySize);
}

export type DotState = 'all' | 'sel' | 'dim';

/** The map source: the selected country's dots marked 'sel' and drawn last, the rest 'dim'. */
export function dotsGeoJSON(dots: Dot[], selected: string | null): GeoJSON.FeatureCollection<GeoJSON.Point> {
  const feature = (d: Dot, state: DotState): GeoJSON.Feature<GeoJSON.Point> => ({
    type: 'Feature',
    properties: { cc: d.cc, kind: d.kind, label: d.label, place: d.place, value: d.value, state },
    geometry: { type: 'Point', coordinates: [d.lng, d.lat] },
  });
  if (!selected) return { type: 'FeatureCollection', features: dots.map((d) => feature(d, 'all')) };
  const rest = dots.filter((d) => d.cc !== selected).map((d) => feature(d, 'dim'));
  const mine = dots.filter((d) => d.cc === selected).map((d) => feature(d, 'sel'));
  return { type: 'FeatureCollection', features: [...rest, ...mine] };
}
