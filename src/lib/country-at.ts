/**
 * The country a point is in, from the 50m world outlines the map already uses.
 * Pictures carry a place and coordinates but no country, so the pages derive it
 * at build time. Loads under plain node (the tests) as well as under Astro.
 */
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { geoBounds, geoContains, geoDistance } from 'd3-geo';
import { COUNTRY_NUMERIC } from '../data/trip-meta.ts';

type Shape = { id?: string | number; geometry: unknown };

type Loaded = { code: string; shape: Shape; box: [[number, number], [number, number]]; pts: [number, number][] };
let shapes: Loaded[] | null = null;

const NEAR_KM = 50;
const EARTH_KM = 6371;

/** Every vertex of a GeoJSON geometry (50m outlines are dense enough to stand in for edges). */
function vertices(g: unknown, out: [number, number][] = []): [number, number][] {
  if (Array.isArray(g)) {
    if (typeof g[0] === 'number') out.push(g as [number, number]);
    else for (const x of g) vertices(x, out);
  } else if (g && typeof g === 'object') vertices((g as { coordinates?: unknown }).coordinates, out);
  return out;
}

function load() {
  if (shapes) return shapes;
  const world = createRequire(import.meta.url)('world-atlas/countries-50m.json');
  const alphaOf = new Map(Object.entries(COUNTRY_NUMERIC).map(([a, n]) => [n, a]));
  const seen = new Set<string>();
  shapes = [];
  for (const f of (feature(world, world.objects.countries) as unknown as { features: Shape[] }).features) {
    const id = String(f.id);
    const code = alphaOf.get(id);
    // Two shapes share 036 (Australia, then the Ashmore and Cartier Islands): the first wins.
    if (!code || seen.has(id)) continue;
    seen.add(id);
    shapes.push({ code, shape: f, box: geoBounds(f as never), pts: vertices(f.geometry) });
  }
  return shapes;
}

/**
 * ISO alpha-2 of the country holding this point. A coastal place whose
 * coordinates fall just outside the outlines gets the nearest country within
 * 50 km; `prefer` (ISO2) wins when two countries are in reach. Null at sea.
 */
export function countryOf(lng: number, lat: number, prefer: string[] = []): string | null {
  const all = load();
  for (const { code, shape } of all) if (geoContains(shape as never, [lng, lat])) return code;
  const pad = 0.5;
  const found: { code: string; km: number }[] = [];
  for (const { code, box, pts } of all) {
    const [[w, s], [e, n]] = box;
    if (lat < s - pad || lat > n + pad) continue;
    const inLng = w <= e ? lng >= w - pad && lng <= e + pad : lng >= w - pad || lng <= e + pad;
    if (!inLng) continue;
    let best = Infinity;
    for (const p of pts) best = Math.min(best, geoDistance([lng, lat], p));
    if (best * EARTH_KM <= NEAR_KM) found.push({ code, km: best * EARTH_KM });
  }
  if (!found.length) return null;
  const wanted = found.filter((f) => prefer.includes(f.code));
  return (wanted.length ? wanted : found).sort((a, b) => a.km - b.km)[0].code;
}
