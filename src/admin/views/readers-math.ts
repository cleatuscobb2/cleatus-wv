// The Readers page's sums and the words made from them, kept apart from the drawing so they can be tested.
import { dayBefore } from '../analytics/format.ts';

/** The periods on offer. 1 is the day in progress alone, as on the analytics page. */
export const RANGES = [1, 7, 30, 90, 365];
const DEFAULT_RANGE = 30;
/** A year of columns is 365 tab stops; past this many the keyboard route is the table. */
export const FOCUSABLE_DAYS = 90;

/** The `?days=` query as one of RANGES; anything else is 30. */
export function periodFrom(raw: string | null): number {
  const n = Number(raw);
  return RANGES.includes(n) ? n : DEFAULT_RANGE;
}
export function rangeLabel(n: number): string {
  return n === 365 ? '1 year' : n === 1 ? '1 day' : `${n} days`;
}

const whole = new Intl.NumberFormat('en-US');
export const fmt = (n: number): string => whole.format(n);
/** "1 view", "1,204 views". */
export const counted = (n: number, word: string): string => `${fmt(n)} ${n === 1 ? word : `${word}s`}`;

// Browsers and Node disagree on small points of en-GB dates (the comma, "Sept"), so dates are
// put into words on the server only and reach the view as strings.
const noon = (day: string) => new Date(`${day}T12:00:00Z`);
export const shortDay = (day: string): string =>
  noon(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const longDay = (day: string): string =>
  noon(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export interface ChangeLine { text: string; dir?: 'up' | 'down' }
/** The line under a headline figure. Null when both periods are empty: there is nothing to say. */
export function changeLine(now: number, before: number, n: number): ChangeLine | null {
  if (!before) return now ? { text: n === 1 ? 'new on this day' : 'new this period' } : null;
  const pct = Math.round(((now - before) / before) * 100);
  const span = n === 1 ? 'day' : `${n} days`;
  const mark = pct > 0 ? '▲' : pct < 0 ? '▼' : '=';
  const text = `${mark} ${Math.abs(pct)}% vs the ${span} before`;
  return pct > 0 ? { text, dir: 'up' } : pct < 0 ? { text, dir: 'down' } : { text };
}

/** A clean top for the axis: 1, 2 or 5 × a power of ten, never below 1. */
export function niceTop(values: number[]): number {
  const max = Math.max(1, ...values);
  const p = 10 ** Math.floor(Math.log10(max));
  return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= max) ?? max;
}
/** Zero, the top, and the middle when it is a whole number of views. */
export function axisTicks(top: number): number[] {
  const half = top / 2;
  return Number.isInteger(half) ? [0, half, top] : [0, top];
}
/**
 * Which days are named under the chart: about six, evenly apart, and always the last one.
 * A label closer to the last than the others are to each other is left out, or the two would touch on a phone.
 */
export function labelledDays(count: number): number[] {
  if (count <= 0) return [];
  const every = Math.ceil(count / 6);
  const last = count - 1;
  const out: number[] = [];
  for (let i = 0; i <= last - every; i += every) out.push(i);
  out.push(last);
  return out;
}

export interface Row { key: string; value: number }
/** Rows with what a full bar stands for, so a row's share is value / max. Never 0: nothing divides by it. */
export interface RowSet { rows: Row[]; max: number }
const rowSet = (rows: Row[]): RowSet => ({ rows, max: Math.max(1, ...rows.map((r) => r.value)) });

/** Largest first, at most `limit`; ties keep the order they came in. */
export function rankedRows(counts: Iterable<[string, number]>, limit: number): RowSet {
  return rowSet([...counts].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([key, value]) => ({ key, value })));
}
/**
 * One day is a single column, which says nothing. It is set beside the day before instead:
 * the day in progress against a whole one, which is why its row says "so far".
 */
export function dayPair(day: string, now: number, before: number): RowSet {
  return rowSet([
    { key: `${shortDay(day)}, so far`, value: now },
    { key: shortDay(dayBefore(day)), value: before },
  ]);
}

/** What the page says when nothing was counted. `day` is set only when the period is that one day. */
export function emptyText(day: string | null, before: number): string {
  if (!day) return 'Nothing counted in this period yet. Counting started when this page went live; readers appear here as they arrive.';
  return `Nothing counted yet on ${shortDay(day)}. A day starts at midnight, California time, so this one may have only just begun.`
    + (before ? ` The day before had ${counted(before, 'page view')}.` : '');
}

/** Countries that could be told; XX is a reader whose country is unknown. */
export const knownCountries = (codes: Iterable<string>): number => [...codes].filter((c) => c !== 'XX').length;
