import test from 'node:test';
import assert from 'node:assert/strict';
import { slowest, speedTotals } from './speed.ts';
import type { PageRow } from '../types.ts';

const g = (good: number, ok: number, poor: number) => ({ g: good, o: ok, p: poor });
function page(path: string, lcp: { g: number; o: number; p: number }, inp = g(0, 0, 0)): PageRow {
  return {
    path, views: 10, measured: 10, secs: 0, avgSecs: 0, depth: {}, stay: {}, clicks: 0, dead: 0, rage: 0,
    landings: 0, onward: 0, leftPct: 0, speed: { lcp, inp, cls: g(0, 0, 0) },
  };
}

const pages = [
  page('/a/', g(8, 1, 1), g(5, 0, 0)),
  page('/b/', g(1, 1, 2), g(2, 1, 0)),
  page('/c/', g(2, 0, 0)),
  page('/d/', g(1, 0, 1)), // only 2 measured
  page('/e/', g(4, 2, 2)),
];

test('speedTotals sums every page when path is null', () => {
  assert.deepEqual(speedTotals(pages, null, 'lcp'), { g: 16, o: 4, p: 6, total: 26 });
  assert.deepEqual(speedTotals(pages, null, 'inp'), { g: 7, o: 1, p: 0, total: 8 });
});

test('speedTotals counts only the one page otherwise', () => {
  assert.deepEqual(speedTotals(pages, '/b/', 'lcp'), { g: 1, o: 1, p: 2, total: 4 });
  assert.deepEqual(speedTotals(pages, '/nowhere/', 'lcp'), { g: 0, o: 0, p: 0, total: 0 });
  assert.deepEqual(speedTotals([], null, 'cls'), { g: 0, o: 0, p: 0, total: 0 });
});

test('slowest keeps pages with at least 3 measured and some poor', () => {
  const rows = slowest(pages);
  assert.deepEqual(rows.map((r) => r.path), ['/b/', '/e/', '/a/']);
  assert.deepEqual(rows[0], { path: '/b/', poorPct: 50, measured: 4 });
});

test('slowest sorts by poorPct, then by measured', () => {
  const tied = [page('/small/', g(2, 0, 2)), page('/big/', g(4, 0, 4)), page('/worst/', g(0, 1, 3))];
  assert.deepEqual(slowest(tied).map((r) => r.path), ['/worst/', '/big/', '/small/']);
  assert.equal(slowest(tied, 1).length, 1);
  assert.deepEqual(slowest([]), []);
});
