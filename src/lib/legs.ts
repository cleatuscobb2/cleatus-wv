/**
 * The lines of a trip's map: one leg from each stop to the next, and how it was travelled.
 * No map in it: src/scripts/journey-map.ts draws what this says.
 */
import type { Way } from '../data/ways.ts';

export type LngLat = [number, number];
export interface Leg {
  /** The entry it arrives at, by its place in the trip's points. */
  i: number;
  /** How; null where nobody wrote it down. */
  by: Way | null;
  coords: LngLat[];
  /** Halfway along, for its icon. */
  mid: LngLat;
}

const RAD = Math.PI / 180;
/** The map's own flat picture of the world, so that a curve drawn on it looks like one. */
const flat = ([lng, lat]: LngLat): LngLat => [lng, Math.log(Math.tan(Math.PI / 4 + (Math.max(-84, Math.min(84, lat)) * RAD) / 2)) / RAD];
const round = ([x, y]: LngLat): LngLat => [x, (2 * Math.atan(Math.exp(y * RAD)) - Math.PI / 2) / RAD];

/** A flight, bowed to the left of the way it goes, so that there and back are two lines and not one. */
export function flight(from: LngLat, to: LngLat, steps = 40): LngLat[] {
  const [ax, ay] = flat(from);
  const [bx, by] = flat(to);
  const cx = (ax + bx) / 2 - (by - ay) * 0.3;
  const cy = (ay + by) / 2 + (bx - ax) * 0.3;
  return Array.from({ length: steps + 1 }, (_, n) => {
    if (n === 0) return from;
    if (n === steps) return to;
    const t = n / steps;
    const at = (a: number, c: number, b: number) => (1 - t) ** 2 * a + 2 * t * (1 - t) * c + t ** 2 * b;
    return round([at(ax, cx, bx), at(ay, cy, by)]);
  });
}

/** Halfway along a line, by its length on the map. */
export function halfway(coords: LngLat[]): LngLat {
  const pts = coords.map(flat);
  const len = pts.slice(1).map((p, k) => Math.hypot(p[0] - pts[k][0], p[1] - pts[k][1]));
  let left = len.reduce((a, b) => a + b, 0) / 2;
  for (let k = 0; k < len.length; k++) {
    if (left <= len[k] && len[k] > 0) {
      const t = left / len[k];
      return round([pts[k][0] + (pts[k + 1][0] - pts[k][0]) * t, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * t]);
    }
    left -= len[k];
  }
  return coords[0];
}

/** One leg into every stop but the first. `from` is the first entry written there. */
export function legsOf(
  stops: readonly { from: number; at: LngLat }[],
  pts: readonly { by?: Way | null; path?: LngLat[] | null }[],
): Leg[] {
  return stops.slice(1).map((s, k) => {
    const a = stops[k].at;
    // Across the date line it goes the short way round.
    const turn = s.at[0] - a[0];
    const b: LngLat = [s.at[0] - (Math.abs(turn) > 180 ? 360 * Math.sign(turn) : 0), s.at[1]];
    const p = pts[s.from];
    const by = p.by ?? null;
    const coords = by === 'plane' && !p.path?.length ? flight(a, b) : [a, ...(p.path ?? []), b];
    return { i: s.from, by, coords, mid: halfway(coords) };
  });
}
