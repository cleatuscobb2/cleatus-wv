/**
 * /advisories.json — every country the US State Department advises on, shaped
 * for the globe and coloured by level when its "Travel advisories" switch is on.
 *
 * Built with the site, from the live feed (src/lib/advisories.ts); if that
 * can't be reached, from the saved copy. The globe fetches this file only when
 * the switch is first turned on, so the map's own load is no heavier.
 */
import { feature } from 'topojson-client';
import world from 'world-atlas/countries-50m.json';
import { COUNTRY_NAMES, COUNTRY_NUMERIC, POINT_MARKERS } from '../data/trip-meta.ts';
import { fetchFeed, type Advisories } from '../lib/advisories.ts';
import { mendAntimeridian, slim, type Feat } from '../lib/geo-shapes.ts';
import snapshot from '../data/advisories-snapshot.json';

/**
 * Places the department advises on separately that the world map has no shape
 * for (too small, or drawn as part of France), shown as dots. [lng, lat].
 */
const DOTS: Record<string, [number, number]> = {
  ...POINT_MARKERS,
  GP: [-61.55, 16.25], MQ: [-61.02, 14.64], BQ: [-68.26, 12.18], GF: [-53.13, 3.93], TV: [179.2, -8.52],
};

async function current(): Promise<Advisories> {
  const live = await fetchFeed();
  if (live) return { ...live, source: 'live' };
  console.warn('advisories.json: travel.state.gov could not be read; using the saved copy');
  return { ...(snapshot as Omit<Advisories, 'source'>), source: 'snapshot' };
}

export async function GET() {
  const adv = await current();
  // Two shapes share Australia's number (036): Australia itself, then the Ashmore and
  // Cartier Islands. The first of each number wins, so Australia isn't replaced by a reef.
  const shapes = new Map<string, Feat>();
  for (const f of (feature(world as never, (world as never as { objects: { countries: unknown } }).objects.countries) as unknown as { features: Feat[] }).features) {
    if (!shapes.has(String(f.id))) shapes.set(String(f.id), f);
  }

  const features: Feat[] = [];
  for (const a of adv.list) {
    const props = { name: a.name, level: a.level, says: a.says, issued: a.issued, url: a.url };
    if (a.at) {
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: a.at }, properties: props });
      continue;
    }
    for (const code of a.codes) {
      const f = shapes.get(COUNTRY_NUMERIC[code] ?? '');
      // A territory's own advisory names it; one covering a whole country keeps the department's name.
      const named = { ...props, name: a.codes.length > 1 ? (COUNTRY_NAMES[code] ?? a.name) : a.name };
      if (f) {
        features.push({ type: 'Feature', geometry: mendAntimeridian({ type: f.geometry.type, coordinates: slim(f.geometry.coordinates) }), properties: named });
      } else {
        const at = DOTS[code];
        if (at) features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: named });
      }
    }
  }
  return new Response(
    JSON.stringify({ asOf: adv.asOf, source: adv.source, type: 'FeatureCollection', features }),
    { headers: { 'content-type': 'application/json' } },
  );
}
