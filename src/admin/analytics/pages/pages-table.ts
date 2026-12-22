// The pages table's columns, sort and filter. Plain logic, tested with node:test.
import { dur, fmt } from '../format.ts';
import type { PageRow } from '../types.ts';

export type SortKey = 'views' | 'time' | 'total' | 'depth' | 'left' | 'landed' | 'clicks' | 'dead';
export interface Column { key: SortKey; label: string; title?: string; phone: boolean; value(p: PageRow): number; show(p: PageRow): string }

const num = (n: number | undefined) => (Number.isFinite(n) ? (n as number) : 0);

// Wording from the old analytics page. `phone` columns stay on screen under 900px.
export const COLUMNS: Column[] = [
  { key: 'views', label: 'Views', phone: true, value: (p) => num(p.views), show: (p) => fmt(num(p.views)) },
  { key: 'time', label: 'Avg time', title: 'Average time actively reading', phone: true, value: (p) => num(p.avgSecs), show: (p) => dur(num(p.avgSecs)) },
  { key: 'total', label: 'Total time', title: 'All reading time on this page', phone: false, value: (p) => num(p.secs), show: (p) => dur(num(p.secs)) },
  { key: 'depth', label: 'Read to end', title: 'Share who reached 90% of the page', phone: true, value: (p) => num(p.depth?.[90]), show: (p) => (p.measured ? `${num(p.depth?.[90])}%` : '–') },
  { key: 'left', label: 'Left site', title: "Estimate: views that didn't go on to another page here", phone: false, value: (p) => num(p.leftPct), show: (p) => (p.views ? `${num(p.leftPct)}%` : '–') },
  { key: 'landed', label: 'Landed', title: 'Visits that started here', phone: false, value: (p) => num(p.landings), show: (p) => fmt(num(p.landings)) },
  { key: 'clicks', label: 'Clicks', phone: false, value: (p) => num(p.clicks), show: (p) => fmt(num(p.clicks)) },
  { key: 'dead', label: 'Dead clicks', title: 'Clicks on something that does nothing', phone: false, value: (p) => num(p.dead), show: (p) => fmt(num(p.dead)) },
];

/** A sorted copy. Ties fall back to views descending, then path ascending, whichever way the column runs. */
export function sortPages(rows: PageRow[], key: SortKey, desc: boolean): PageRow[] {
  const col = COLUMNS.find((c) => c.key === key) ?? COLUMNS[0];
  return [...rows].sort((a, b) => {
    const d = desc ? col.value(b) - col.value(a) : col.value(a) - col.value(b);
    if (d) return d;
    const v = num(b.views) - num(a.views);
    if (v) return v;
    return a.path < b.path ? -1 : a.path > b.path ? 1 : 0;
  });
}

/** Rows whose title or path contains the query, ignoring case. A blank query keeps every row. */
export function filterPages(rows: PageRow[], q: string, titleOf: (p: string) => string): PageRow[] {
  const needle = q.trim().toLowerCase();
  if (!needle) return rows.slice();
  return rows.filter((p) => p.path.toLowerCase().includes(needle) || titleOf(p.path).toLowerCase().includes(needle));
}
