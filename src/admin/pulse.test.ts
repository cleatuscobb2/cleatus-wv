import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seriesField, seriesFrom, sparkFor } from './pulse.ts';
import { periodWindows } from './readers.ts';
import { validSelection } from './analytics/selection.ts';

test('seriesField maps each kind to its rd field', () => {
  assert.deepEqual(seriesField('country', 'DE'), { kind: 'country', key: 'DE', field: 'c:DE' });
  assert.equal(seriesField('country', 'XX')?.field, 'c:XX');
  assert.equal(seriesField('source', '(direct)')?.field, 'r:(direct)');
  assert.equal(seriesField('source', 'news.ycombinator.com')?.field, 'r:news.ycombinator.com');
  const page = seriesField('page', '/K2/Day-9');
  assert.equal(page?.key, '/k2/day-9/');
  assert.equal(page?.field, 'p:/k2/day-9/');
});

test('seriesField refuses anything else', () => {
  for (const [k, x] of [
    ['country', 'de'], ['country', 'DEU'], ['source', '<b>x</b>'], ['source', 'a'.repeat(81)],
    ['page', '/admin/x/'], ['page', 'https://x.com/'], ['city', 'Hanoi'],
  ]) assert.equal(seriesField(k, x), null, `${k} ${x}`);
});

test('the server and the page agree on what a selection is', () => {
  const inputs: [string, string][] = [
    ['country', 'DE'], ['country', 'XX'], ['country', 'de'], ['country', 'DEU'],
    ['source', '(direct)'], ['source', 't.co'], ['source', 'a b'], ['source', 'a'.repeat(81)],
    ['page', '/k2/day-9/'], ['page', '/admin/x/'], ['page', '/api/x/'], ['page', '//x'],
    ['city', 'x'], ['page', '/'],
  ];
  assert.equal(inputs.length, 14);
  for (const [k, x] of inputs) {
    assert.equal(seriesField(k, x) !== null, validSelection(k, x) !== null, `${k} ${x}`);
  }
});

test('seriesFrom sums each period and keeps day order', () => {
  assert.deepEqual(
    seriesFrom(['2026-12-20', '2026-12-21'], ['2026-12-18', '2026-12-19'], ['3', null, '5', '0']),
    { days: [{ day: '2026-12-20', views: 5 }, { day: '2026-12-21', views: 0 }], views: 5, prevViews: 3 },
  );
});

test('sparkFor returns only the asked paths, bucketed', () => {
  assert.deepEqual(sparkFor(new Map([['/a/', [1, 2, 3, 4]], ['/b/', [0, 0, 0, 1]]]), ['/a/', '/c/'], 2), { '/a/': [3, 7] });
});

test('a series has exactly as many days as the overview, for every period', () => {
  // readOverview and readReport draw the period from periodWindows(n).current, readSeries the same,
  // and seriesFrom keeps one point per current day; the page draws a series only when they match.
  for (const now of [new Date('2026-12-22T00:00:01Z'), new Date('2026-12-22T23:59:59Z'), new Date('2024-03-01T12:00:00Z')]) {
    for (const n of [1, 7, 30, 90, 365]) {
      const { current, previous } = periodWindows(n, now);
      assert.equal(current.length, n, `current ${n}`);
      assert.equal(previous.length, n, `previous ${n}`);
      assert.equal(new Set([...previous, ...current]).size, 2 * n, `no day twice ${n}`);
      assert.ok(previous[n - 1] < current[0], `previous ends before current ${n}`);
      const s = seriesFrom(current, previous, Array(2 * n).fill('1'));
      assert.equal(s.days.length, current.length, `series ${n}`);
      assert.deepEqual(s.days.map((d) => d.day), current);
    }
  }
});
