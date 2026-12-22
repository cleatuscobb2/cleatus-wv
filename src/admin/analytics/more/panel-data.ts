// Pure helpers for the compact panels: fixed bucket orders, "came from" rows, and the Vercel comparison.
import { pct, sourceName } from '../format.ts';
import type { BarRow, PageDetail, Row, VercelResult } from '../types.ts';

/** Rows in a fixed order; a key nobody reported is shown at 0. */
export function inOrder(rows: Row[], order: string[]): Row[] {
  return order.map((key) => ({ key, value: rows.find((r) => r.key === key)?.value ?? 0 }));
}

export const GAP_ORDER: string[] = ['1', '2-7', '8-30', '31-90', '91+'];
export const GAP_NAMES: Record<string, string> = {
  '1': 'A day or less', '2-7': '2–7 days', '8-30': '8–30 days', '31-90': '1–3 months', '91+': 'Over 3 months',
};
export const VISIT_ORDER: string[] = ['1', '2', '3-5', '6-10', '11+'];

/** Where a page's readers were just before: other sites and other pages of this one, biggest first. */
export function cameFromRows(d: Pick<PageDetail, 'referrers' | 'cameFrom'>, titleOf: (p: string) => string, limit = 8): BarRow[] {
  const rows: BarRow[] = [
    ...d.referrers.map((r) => ({ key: r.key, value: r.value, label: sourceName(r.key) })),
    ...d.cameFrom.map((r) => ({ key: r.key, value: r.value, label: titleOf(r.key) })),
  ];
  return rows.filter((r) => r.value > 0).sort((a, b) => b.value - a.value).slice(0, limit);
}

type VercelOk = Extract<VercelResult, { status: 'ok' }>;

/**
 * Vercel only knows the days since it was turned on, so compare those days and no others.
 * `visitors` is Vercel's visitors over the same days, added up by day.
 */
export function vercelCompare(v: VercelOk, days: { day: string; views: number }[]):
  { first: string; theirs: number; ours: number; apartPct: number; visitors: number } | null {
  const counted = v.series.filter((x) => x.views > 0);
  if (!counted.length) return null;
  const first = counted.reduce((m, x) => (x.day < m ? x.day : m), counted[0].day);
  const theirs = counted.reduce((s, x) => s + x.views, 0);
  const visitors = counted.reduce((s, x) => s + x.visitors, 0);
  const ours = days.filter((x) => x.day >= first).reduce((s, x) => s + x.views, 0);
  return { first, theirs, ours, apartPct: pct(Math.abs(theirs - ours), theirs), visitors };
}
