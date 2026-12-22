import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scopeOf, selectionLabel, type PanelId, type Scope } from './scope.ts';
import type { Selection } from './selection.ts';

const sels: Selection[] = [null, { kind: 'country', key: 'DE' }, { kind: 'source', key: 't.co' }, { kind: 'page', key: '/a/' }];
const S = 'site', N = 'narrowed', A = 'all-readers', H = 'hidden';
const matrix: Record<PanelId, Scope[]> = {
  views: [S, N, N, N], trend: [S, N, N, N],
  readers: [S, A, A, A], insights: [S, A, A, A], pages: [S, A, A, A], when: [S, A, A, A], people: [S, A, A, A], search: [S, A, A, A], vercel: [S, A, A, A],
  globe: [S, N, A, N],
  narrowedPages: [H, N, H, H],
  detail: [H, H, H, N],
  paths: [S, A, A, N], speed: [S, A, A, N],
  sources: [S, A, N, N],
};

test('scopeOf follows the matrix', () => {
  for (const [panel, row] of Object.entries(matrix)) {
    sels.forEach((sel, i) => assert.equal(scopeOf(panel as PanelId, sel), row[i], `${panel} / ${sel?.kind ?? 'none'}`));
  }
});

test('selectionLabel', () => {
  const titleOf = (p: string) => `Title of ${p}`;
  const cn = (cc: string) => (cc === 'DE' ? 'Germany' : cc);
  assert.equal(selectionLabel({ kind: 'country', key: 'DE' }, titleOf, cn), 'Germany');
  assert.equal(selectionLabel({ kind: 'source', key: '(direct)' }, titleOf, cn), 'Direct or unknown');
  assert.equal(selectionLabel({ kind: 'source', key: 'google.com' }, titleOf, cn), 'google.com');
  assert.equal(selectionLabel({ kind: 'page', key: '/a/' }, titleOf, cn), 'Title of /a/');
});
