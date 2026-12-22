/**
 * The country a point is in, from the 50m world outlines the map already uses.
 * Pictures carry a place and coordinates but no country, so the pages derive it
 * at build time. Loads under plain node (the tests) as well as under Astro.
 */
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { geoContains } from 'd3-geo';
import { COUNTRY_NUMERIC } from '../data/trip-meta.ts';

type Shape = { id?: string | number; geometry: unknown };

let shapes: { code: string; shape: Shape }[] | null = null;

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
    shapes.push({ code, shape: f });
  }
  return shapes;
}

/** ISO alpha-2 of the country holding this point, or null (open sea, or no outline). */
export function countryOf(lng: number, lat: number): string | null {
  for (const { code, shape } of load()) if (geoContains(shape as never, [lng, lat])) return code;
  return null;
}
