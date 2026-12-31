/**
 * A small map for the home page's "Where are we now": the trip's countries,
 * the land around them, the stops so far and a mark on the latest. Drawn once,
 * when the site is built, as plain SVG paths — no tiles, no script, nothing to
 * load. Runs under plain node too (the tests).
 */
import { createRequire } from 'node:module';
import { feature } from 'topojson-client';
import { geoCentroid, geoMercator, geoPath } from 'd3-geo';
import { COUNTRY_NUMERIC } from '../data/trip-meta.ts';

type Shape = { type: 'Feature'; id?: string | number; geometry: unknown; properties?: unknown };

const loaded: Record<string, Shape[]> = {};
/** The world's outlines: '50m' has the detail (and Hong Kong, Singapore); '110m' is a tenth the size. */
function shapes(detail: '50m' | '110m'): Shape[] {
  if (loaded[detail]) return loaded[detail];
  const topo = createRequire(import.meta.url)(`world-atlas/countries-${detail}.json`);
  const seen = new Set<string>();
  // Two shapes share 036 (Australia, then the Ashmore and Cartier Islands): the first wins.
  return (loaded[detail] = (feature(topo, topo.objects.countries) as unknown as { features: Shape[] }).features.filter((f) => {
    const id = String(f.id);
    if (f.id != null && seen.has(id)) return false;
    seen.add(id);
    return true;
  }));
}

export interface Locator {
  w: number;
  h: number;
  /** The land in view that isn't one of the trip's countries. */
  land: string;
  /** The trip's countries. */
  trip: string;
  /** A line through the stops, in order; empty with fewer than two. */
  route: string;
  /** Each stop, where it falls on the drawing. The last is where they are. */
  dots: [number, number][];
  /** What they came through between them: a layover, a change. */
  via: [number, number][];
}

/**
 * @param countries ISO alpha-2 codes of the trip's countries
 * @param stops     [lng, lat] of each stop so far, oldest first
 * @param through   for each of those stops, the ones on the way to it
 */
export function locator(countries: string[], stops: [number, number][], through: [number, number][][] = [], w = 640, h = 420): Locator {
  const ids = new Set(countries.map((c) => COUNTRY_NUMERIC[c]).filter(Boolean));
  const ours = shapes('50m').filter((f) => ids.has(String(f.id)));

  /** The whole way, in order. */
  const way = stops.flatMap((s, i) => [...(through[i] ?? []), s]);

  // What must be in view: the trip's countries and every stop (a layover may be outside them).
  const frame = {
    type: 'FeatureCollection',
    features: [
      ...ours,
      ...(way.length ? [{ type: 'Feature', geometry: { type: 'MultiPoint', coordinates: way }, properties: {} }] : []),
    ],
  };
  const pad = Math.round(Math.min(w, h) * 0.09);
  const projection = geoMercator();
  if (frame.features.length) {
    // Turn the globe to face the frame first, so a country that crosses the date line stays in one piece.
    const [lng] = geoCentroid(frame as never);
    projection.rotate([-lng, 0]).fitExtent([[pad, pad], [w - pad, h - pad]], frame as never);
    // One city is no frame at all: never closer than about a third of a country. A single point has no
    // size to fit either — the fit comes back infinite or not a number — so this is asked the other
    // way round: anything that isn't a sound, wide-enough view starts again from the widest allowed.
    const widest = w / (2 * Math.PI) * 60;
    if (!(projection.scale() <= widest) || !projection.translate().every(Number.isFinite)) {
      projection.scale(widest).translate([w / 2, h / 2]);
      const [x, y] = geoPath(projection).centroid(frame as never);
      if (Number.isFinite(x) && Number.isFinite(y)) projection.translate([w - x, h - y]);
    }
  } else {
    projection.fitSize([w, h], { type: 'Sphere' } as never);
  }
  projection.clipExtent([[0, 0], [w, h]]);
  const draw = (features: Shape[], digits: number) => geoPath(projection).digits(digits)({ type: 'FeatureCollection', features } as never) ?? '';

  // How much outline to draw depends on how much of the world is in view: a trip
  // across a continent reads fine from the coarse outlines, and a city needs the fine ones.
  const scale = projection.scale();
  const coarse = shapes('110m');
  const inCoarse = new Set(coarse.map((f) => String(f.id)));
  const tripShapes = scale < 520
    ? [...coarse.filter((f) => ids.has(String(f.id))), ...ours.filter((f) => !inCoarse.has(String(f.id)))]
    : ours;
  const rest = (scale > 2500 ? shapes('50m') : coarse).filter((f) => !ids.has(String(f.id)));

  const drawn = (at: [number, number][]) =>
    at.map((s) => projection(s)).filter((p): p is [number, number] => !!p).map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10] as [number, number]);
  return {
    w, h,
    land: draw(rest, 0),
    trip: draw(tripShapes, 1),
    route: way.length > 1 ? `M${drawn(way).map((d) => d.join(',')).join('L')}` : '',
    dots: drawn(stops),
    via: drawn(through.flat()),
  };
}
