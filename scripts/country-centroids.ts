/**
 * Writes src/admin/analytics/globe/centroids.json: the middle of every country,
 * as { "AF": [lng, lat], … } rounded to 2 decimals. The analytics globe puts a
 * country's "city not known" views there. About 4.5 KB, in place of the 236 KB
 * world atlas the old Where tab loaded in the browser.
 *
 *   node --experimental-strip-types scripts/country-centroids.ts
 */
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as topo from 'topojson-client';
import { geoArea, geoCentroid } from 'd3-geo';
import { COUNTRY_NUMERIC } from '../src/data/trip-meta.ts';

const require = createRequire(import.meta.url);
const world = JSON.parse(readFileSync(require.resolve('world-atlas/countries-50m.json'), 'utf8'));
const shapes = topo.feature(world, world.objects.countries) as unknown as GeoJSON.FeatureCollection;

// The atlas can carry two features under one id (036 is Australia and Ashmore Reef): keep the larger.
const byNumeric = new Map<string, GeoJSON.Feature>();
for (const f of shapes.features) {
  if (f.id === undefined) continue;
  const id = String(f.id).padStart(3, '0');
  const had = byNumeric.get(id);
  if (!had || geoArea(f as never) > geoArea(had as never)) byNumeric.set(id, f);
}

const round = (n: number) => Math.round(n * 100) / 100;

/**
 * The middle of a country's largest piece of land. The centroid of every piece
 * together lands France in the Bay of Biscay (French Guiana pulls it west) and
 * the United States in the far north; the main piece keeps each dot on land.
 */
function mainland(f: GeoJSON.Feature): GeoJSON.Feature {
  const g = f.geometry;
  if (!g || g.type !== 'MultiPolygon') return f;
  let best = g.coordinates[0], top = -1;
  for (const rings of g.coordinates) {
    const a = geoArea({ type: 'Polygon', coordinates: rings } as never);
    if (a > top) { top = a; best = rings; }
  }
  return { ...f, geometry: { type: 'Polygon', coordinates: best } };
}

const out: Record<string, [number, number]> = {};
for (const [cc, numeric] of Object.entries(COUNTRY_NUMERIC).sort(([a], [b]) => a.localeCompare(b))) {
  const f = byNumeric.get(numeric.padStart(3, '0'));
  if (!f) continue;
  const [lng, lat] = geoCentroid(mainland(f) as never);
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) continue;
  out[cc] = [round(lng), round(lat)];
}

const file = fileURLToPath(new URL('../src/admin/analytics/globe/centroids.json', import.meta.url));
const text = JSON.stringify(out) + '\n';
writeFileSync(file, text);
console.log(`${Object.keys(out).length} countries, ${(text.length / 1024).toFixed(1)} KB, DE ${JSON.stringify(out.DE)}`);
