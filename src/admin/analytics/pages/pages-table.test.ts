import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COLUMNS, filterPages, sortPages } from './pages-table.ts';
import type { PageRow } from '../types.ts';

const grades = { g: 0, o: 0, p: 0 };
function row(path: string, views: number, avgSecs: number): PageRow {
  return {
    path, views, measured: views, secs: avgSecs * views, avgSecs,
    depth: { 25: 0, 50: 0, 75: 0, 90: 0, 100: 0 }, stay: { 10: 0, 30: 0, 60: 0, 180: 0, 600: 0 },
    clicks: 0, dead: 0, rage: 0, landings: 0, onward: 0, leftPct: 0,
    speed: { lcp: grades, cls: grades, inp: grades },
  };
}

const rows = [row('/b/', 10, 30), row('/a/', 50, 90), row('/c/', 20, 5), row('/d/', 40, 60)];
const paths = (r: PageRow[]) => r.map((p) => p.path);

test('sortPages by time, descending and ascending', () => {
  assert.deepEqual(paths(sortPages(rows, 'time', true)), ['/a/', '/d/', '/b/', '/c/']);
  assert.deepEqual(paths(sortPages(rows, 'time', false)), ['/c/', '/b/', '/d/', '/a/']);
});

test('sortPages ties fall back to views descending, then path ascending', () => {
  const tied = [row('/z/', 10, 30), row('/y/', 99, 30), row('/x/', 10, 30), row('/w/', 5, 60)];
  assert.deepEqual(paths(sortPages(tied, 'time', true)), ['/w/', '/y/', '/x/', '/z/']);
  // The fallback doesn't flip with the direction.
  assert.deepEqual(paths(sortPages(tied, 'time', false)), ['/y/', '/x/', '/z/', '/w/']);
});

test('sortPages does not mutate its input', () => {
  const input = [...rows];
  const before = paths(input);
  sortPages(input, 'views', true);
  sortPages(input, 'time', false);
  assert.deepEqual(paths(input), before);
});

test('filterPages matches a title regardless of case, and a path substring', () => {
  const titles: Record<string, string> = { '/a/': 'Annapurna Done', '/b/': 'Bday in Pokhara', '/c/': 'Map', '/d/': 'Trips' };
  const titleOf = (p: string) => titles[p] ?? p;
  assert.deepEqual(paths(filterPages(rows, 'POKHARA', titleOf)), ['/b/']);
  assert.deepEqual(paths(filterPages(rows, 'annapurna d', titleOf)), ['/a/']);
  assert.deepEqual(paths(filterPages(rows, '/c', titleOf)), ['/c/']);
});

test('filterPages trims the query; an empty one returns every row', () => {
  const titleOf = (p: string) => (p === '/c/' ? 'Map' : p);
  assert.deepEqual(paths(filterPages(rows, '  map  ', titleOf)), ['/c/']);
  assert.deepEqual(paths(filterPages(rows, '', titleOf)), paths(rows));
  assert.deepEqual(paths(filterPages(rows, '   ', titleOf)), paths(rows));
});

test('COLUMNS keys in order; phone columns are views, time and depth', () => {
  assert.deepEqual(COLUMNS.map((c) => c.key), ['views', 'time', 'total', 'depth', 'left', 'landed', 'clicks', 'dead']);
  assert.deepEqual(COLUMNS.filter((c) => c.phone).map((c) => c.key), ['views', 'time', 'depth']);
});

test('COLUMNS show a dash, never NaN, for a page with nothing measured', () => {
  const empty = { ...row('/e/', 0, 0), measured: 0 };
  for (const c of COLUMNS) {
    const s = c.show(empty);
    assert.ok(!/NaN|Infinity/.test(s), `${c.key}: ${s}`);
    assert.ok(Number.isFinite(c.value(empty)), c.key);
  }
});
