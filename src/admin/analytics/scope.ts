import type { Selection, Sel } from './selection.ts';
import { sourceName } from './format.ts';

export type PanelId = 'views' | 'readers' | 'trend' | 'insights' | 'globe' | 'narrowedPages' | 'pages'
  | 'detail' | 'paths' | 'when' | 'sources' | 'people' | 'search' | 'speed' | 'vercel';
export type Scope = 'site' | 'narrowed' | 'all-readers' | 'hidden';

const S = 'site', N = 'narrowed', A = 'all-readers', H = 'hidden';
// none, country, source, page
const MATRIX: Record<PanelId, readonly [Scope, Scope, Scope, Scope]> = {
  views: [S, N, N, N], trend: [S, N, N, N],
  readers: [S, A, A, A], insights: [S, A, A, A], pages: [S, A, A, A], when: [S, A, A, A],
  people: [S, A, A, A], search: [S, A, A, A], vercel: [S, A, A, A],
  globe: [S, N, A, N],
  narrowedPages: [H, N, H, H],
  detail: [H, H, H, N],
  paths: [S, A, A, N], speed: [S, A, A, N],
  sources: [S, A, N, N],
};
const COL = { country: 1, source: 2, page: 3 } as const;

export function scopeOf(panel: PanelId, sel: Selection): Scope {
  return MATRIX[panel][sel ? COL[sel.kind] : 0];
}

export function selectionLabel(sel: Sel, titleOf: (p: string) => string, countryName: (cc: string) => string): string {
  if (sel.kind === 'country') return countryName(sel.key);
  if (sel.kind === 'source') return sourceName(sel.key);
  return titleOf(sel.key);
}
