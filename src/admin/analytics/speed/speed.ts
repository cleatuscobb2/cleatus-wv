// How fast the site feels in readers' own browsers, from each page's graded web-vitals counts.
import { pct } from '../format.ts';
import type { PageRow } from '../types.ts';

export type Metric = 'lcp' | 'inp' | 'cls';
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/** Good, needs-work and poor counts for one metric: every page, or only `path`. */
export function speedTotals(pages: PageRow[], path: string | null, m: Metric): { g: number; o: number; p: number; total: number } {
  let g = 0, o = 0, p = 0;
  for (const row of pages) {
    if (path !== null && row.path !== path) continue;
    const s = row.speed?.[m];
    if (!s) continue;
    g += n(s.g); o += n(s.o); p += n(s.p);
  }
  return { g, o, p, total: g + o + p };
}

/** Pages whose loading is most often poor: at least 3 measured, worst share first, then the most measured. */
export function slowest(pages: PageRow[], limit = 10): { path: string; poorPct: number; measured: number }[] {
  return pages
    .map((row) => {
      const t = speedTotals([row], row.path, 'lcp');
      return { path: row.path, poorPct: pct(t.p, t.total), measured: t.total };
    })
    .filter((x) => x.measured >= 3 && x.poorPct > 0)
    .sort((a, b) => b.poorPct - a.poorPct || b.measured - a.measured)
    .slice(0, limit);
}
