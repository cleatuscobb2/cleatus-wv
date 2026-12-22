/**
 * Country shapes for the globe, shared by /map-data.json and /advisories.json:
 * coordinates slimmed for the wire, rings mended where they cross the
 * antimeridian, and the centre and bounds of a country's biggest piece.
 */
import { geoArea, geoBounds, geoCentroid } from 'd3-geo';

export type Geom = { type: string; coordinates: unknown };
export type Feat = { type: 'Feature'; id?: string; geometry: Geom; properties: Record<string, unknown> };

/** Round to 2 decimals (~1 km) and drop the repeats that leaves behind. */
export function slim(c: unknown): unknown {
  if (typeof (c as number[])[0] === 'number') {
    const [x, y] = c as number[];
    return [Math.round(x * 100) / 100, Math.round(y * 100) / 100];
  }
  const arr = (c as unknown[]).map(slim);
  if (Array.isArray(arr[0]) && typeof (arr[0] as number[])[0] === 'number') {
    const out = arr.filter((p, i) => i === 0 || String(p) !== String(arr[i - 1]));
    return out.length >= 4 ? out : arr;
  }
  return arr;
}

/*
 * The antimeridian. Russia (Chukotka, Wrangel Island) and Fiji have rings whose
 * edges jump from +179.9° to −180°; a web map draws that jump the long way round
 * the world — a band circling the pole and a stray wedge across Europe. So each
 * ring is first made continuous (no step wider than 180°), then any polygon that
 * spills past ±180° is cut there into a piece on each side, the far piece moved
 * back by 360°.
 */
type Ring = number[][];

function unwrap(ring: Ring): Ring {
  const out: Ring = [[...ring[0]]];
  for (let i = 1; i < ring.length; i++) {
    let x = ring[i][0];
    const prev = out[i - 1][0];
    while (x - prev > 180) x -= 360;
    while (x - prev < -180) x += 360;
    out.push([x, ring[i][1]]);
  }
  // Keep the bulk of the ring in [-180, 180].
  const mid = (Math.min(...out.map((p) => p[0])) + Math.max(...out.map((p) => p[0]))) / 2;
  const shift = mid > 180 ? -360 : mid < -180 ? 360 : 0;
  return shift ? out.map(([x, y]) => [x + shift, y]) : out;
}

/** Sutherland–Hodgman against one vertical line: keep the side where `keep(x)` holds. */
function clipAt(ring: Ring, at: number, keep: (x: number) => boolean): Ring {
  const out: Ring = [];
  for (let i = 0; i < ring.length - 1; i++) {
    const [ax, ay] = ring[i];
    const [bx, by] = ring[i + 1];
    const ain = keep(ax);
    const bin = keep(bx);
    if (ain) out.push([ax, ay]);
    if (ain !== bin) out.push([at, ay + ((at - ax) / (bx - ax)) * (by - ay)]);
  }
  if (out.length) out.push([...out[0]]);
  return out.length >= 4 ? out : [];
}

function splitPolygon(poly: Ring[]): Ring[][] {
  const rings = poly.map(unwrap);
  const xs = rings.flatMap((r) => r.map((p) => p[0]));
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  if (hi <= 180 && lo >= -180) return [rings];
  const at = hi > 180 ? 180 : -180;
  const shift = hi > 180 ? -360 : 360;
  const near = rings.map((r) => clipAt(r, at, (x) => (hi > 180 ? x <= at : x >= at)));
  const far = rings
    .map((r) => clipAt(r, at, (x) => (hi > 180 ? x >= at : x <= at)))
    .map((r) => r.map(([x, y]) => [x + shift, y]));
  // A hole only survives on a side where its outer ring does.
  return [near, far].filter((side) => side[0]?.length).map((side) => side.filter((r) => r.length));
}

export function mendAntimeridian(g: Geom): Geom {
  if (g.type !== 'Polygon' && g.type !== 'MultiPolygon') return g;
  const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as Ring[][];
  const out = polys.flatMap(splitPolygon);
  return out.length === 1 ? { type: 'Polygon', coordinates: out[0] } : { type: 'MultiPolygon', coordinates: out };
}

/** Centre of the biggest piece — France's, not somewhere between Paris and Guiana. */
export function heartOf(g: Geom): [number, number] {
  if (g.type !== 'MultiPolygon') return geoCentroid(g as never) as [number, number];
  const parts = (g.coordinates as unknown[]).map((coordinates) => ({ type: 'Polygon', coordinates }));
  const big = parts.sort((a, b) => geoArea(b as never) - geoArea(a as never))[0];
  return geoCentroid(big as never) as [number, number];
}

/**
 * Bounds of the biggest piece, for flying to a country. One that wraps past the
 * antimeridian (Russia's Chukotka) stops at 180°: a box whose east edge is past
 * 180 is read by the map as wrapping the other way round the world, and the
 * camera ends up over the Atlantic.
 */
export function boxOf(g: Geom): [number, number, number, number] {
  let target: Geom = g;
  if (g.type === 'MultiPolygon') {
    const parts = (g.coordinates as unknown[]).map((coordinates) => ({ type: 'Polygon', coordinates }));
    target = parts.sort((a, b) => geoArea(b as never) - geoArea(a as never))[0];
  }
  const [[w, s], [e, n]] = geoBounds(target as never);
  return [w, s, e < w ? 180 : e, n];
}
