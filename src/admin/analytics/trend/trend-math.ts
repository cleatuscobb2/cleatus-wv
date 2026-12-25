// Geometry for the trend chart: the axis, the line, the crosshair, the brush and zoom.
import { dayBefore, dayLabel } from '../format.ts';

export type TrendPoint = { day: string; views: number; visitors?: number };

/** The smallest 1, 2, 5 or 10 × 10^k at least `top`; 0 (or less) gives 1. */
export function niceMax(top: number): number {
  if (!(top > 1)) return 1;
  const p = 10 ** Math.floor(Math.log10(top));
  for (const m of [1, 2, 5, 10]) if (m * p >= top) return m * p;
  return 10 * p;
}

/** Gridlines at 0, half and the top; the half only when it is a whole number. */
export function yTicks(max: number): number[] {
  const half = max / 2;
  return Number.isInteger(half) && half > 0 ? [0, half, max] : [0, max];
}

/** Indexes to label along `n` days, evenly spaced, at most `maxLabels` of them. */
export function dateTicks(n: number, maxLabels: number): number[] {
  if (n <= 0 || maxLabels <= 0) return [];
  const step = Math.max(1, Math.ceil(n / maxLabels));
  const out: number[] = [];
  for (let i = 0; i < n; i += step) out.push(i);
  return out;
}

/** An SVG path through the values, one decimal place. */
export function linePath(values: number[], x: (i: number) => number, y: (v: number) => number): string {
  return values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
}

/** The day nearest a pointer at `px`, for `n` days spread across `width` from `left`. */
export function nearestIndex(px: number, left: number, width: number, n: number): number {
  if (n <= 1 || !(width > 0)) return 0;
  const i = Math.round(((px - left) / width) * (n - 1));
  return Math.min(n - 1, Math.max(0, i));
}

/** The points inside the zoom range, ends included; all of them with no range or none inside it. */
export function zoomSlice<T extends { day: string }>(points: T[], range: [string, string] | null): T[] {
  if (!range) return points;
  const [a, b] = range[0] <= range[1] ? range : [range[1], range[0]];
  const inside = points.filter((p) => p.day >= a && p.day <= b);
  return inside.length ? inside : points;
}

/** The days a drag from index i0 to i1 covers, in order; a drag within one day is no range. */
export function brushRange(days: string[], i0: number, i1: number): [string, string] | null {
  if (i0 === i1) return null;
  const lo = Math.max(0, Math.min(i0, i1)), hi = Math.min(days.length - 1, Math.max(i0, i1));
  if (lo >= hi || days[lo] === undefined || days[hi] === undefined) return null;
  return [days[lo], days[hi]];
}

/** The day with the most views, the latest of a tie; none when nothing was counted. */
export function busiest(points: { day: string; views: number }[]): { day: string; views: number } | null {
  let best: { day: string; views: number } | null = null;
  for (const p of points) if (p.views > 0 && (!best || p.views >= best.views)) best = p;
  return best ? { day: best.day, views: best.views } : null;
}

/**
 * Labels for the date ticks at `idx`. When the days cross a year, the first tick and
 * the first tick of each new year carry the year ("23 Dec 2025", "1 Jan 2026").
 */
export function dateTickLabels(days: string[], idx: number[], label: (day: string) => string): string[] {
  const year = (d: string) => d.slice(0, 4);
  const crosses = days.length > 1 && year(days[0]) !== year(days[days.length - 1]);
  let prev = '';
  return idx.map((i) => {
    const d = days[i];
    if (!d) return '';
    const y = year(d);
    const out = crosses && y !== prev ? `${label(d)} ${y}` : label(d);
    prev = y;
    return out;
  });
}

/**
 * The selection's series, only when it is this selection's and this period's: while a new pick
 * or period loads, the store can still hold the previous one, which must not be drawn as this one.
 */
export function seriesFor<S extends { kind: string; key: string; days: unknown[] }>(
  sel: { kind: string; key: string } | null, series: S | null | undefined, periodDays: number,
): S | null {
  if (!sel || !series) return null;
  if (series.kind !== sel.kind || series.key !== sel.key) return null;
  if (!Array.isArray(series.days) || series.days.length !== periodDays) return null;
  return series;
}

/**
 * A single day beside the day before it, as two rows of bars. The day itself is still in
 * progress, so its row says "so far"; a count that isn't a number shows as 0.
 */
export function dayRows(day: string, now: number, before: number): { key: string; value: number; label: string }[] {
  const n = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
  const prev = dayBefore(day);
  return [
    { key: day, value: n(now), label: `${dayLabel(day)}, so far` },
    { key: prev, value: n(before), label: dayLabel(prev) },
  ];
}

export const MISMATCH = "These numbers didn't line up. Try again.";

/**
 * What to show for a selection's series: draw it, wait for it, or say why not. The series and
 * the overview load separately, and either can land first: while either is still loading, a
 * series that doesn't fit the overview's days is a wait. Only when both have settled and the
 * days still differ is it an error.
 */
export function seriesState<S extends { kind: string; key: string; days: unknown[] }>(
  sel: { kind: string; key: string } | null,
  store: { series: S | null; loading: boolean; error: string | null; for: { kind: string; key: string } | null },
  periodDays: number,
  overviewLoading = false,
): { series: S } | { wait: true } | { error: string } {
  const series = seriesFor(sel, store.series, periodDays);
  if (series) return { series };
  if (store.loading || overviewLoading) return { wait: true };
  if (store.error) return { error: store.error };
  const settled = sel && store.for && store.for.kind === sel.kind && store.for.key === sel.key;
  return settled ? { error: MISMATCH } : { wait: true };
}
