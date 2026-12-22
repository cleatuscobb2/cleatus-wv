import { test } from 'node:test';
import assert from 'node:assert/strict';
import { niceMax, yTicks, dateTicks, linePath, nearestIndex, zoomSlice, brushRange, busiest, axisNumber, spanLabel, seriesFor } from './trend-math.ts';

test('niceMax rounds up to 1, 2, 5 or 10 times a power of ten', () => {
  const cases: [number, number][] = [[0, 1], [1, 1], [7, 10], [10, 10], [12, 20], [230, 500], [501, 1000], [1000, 1000]];
  for (const [top, want] of cases) assert.equal(niceMax(top), want, `niceMax(${top})`);
});

test('yTicks keeps whole numbers only', () => {
  assert.deepEqual(yTicks(500), [0, 250, 500]);
  assert.deepEqual(yTicks(5), [0, 5]);
  assert.deepEqual(yTicks(1), [0, 1]);
  assert.deepEqual(yTicks(20), [0, 10, 20]);
});

test('dateTicks spaces at most maxLabels labels', () => {
  assert.deepEqual(dateTicks(30, 6), [0, 5, 10, 15, 20, 25]);
  assert.deepEqual(dateTicks(1, 6), [0]);
  assert.deepEqual(dateTicks(0, 6), []);
});

test('linePath', () => {
  assert.equal(linePath([1, 2], (i) => i * 10, (v) => 100 - v), 'M0.0,99.0L10.0,98.0');
  assert.equal(linePath([], (i) => i, (v) => v), '');
});

test('nearestIndex snaps and clamps', () => {
  assert.equal(nearestIndex(55, 10, 100, 11), 5);
  assert.equal(nearestIndex(-50, 10, 100, 11), 0);
  assert.equal(nearestIndex(500, 10, 100, 11), 10);
  assert.equal(nearestIndex(55, 10, 100, 1), 0);
});

const pts = ['d1', 'd2', 'd3', 'd4', 'd5'].map((day, i) => ({ day, views: i }));

test('zoomSlice keeps the range inclusive, or everything', () => {
  assert.deepEqual(zoomSlice(pts, ['d2', 'd4']).map((p) => p.day), ['d2', 'd3', 'd4']);
  assert.equal(zoomSlice(pts, null).length, 5);
  assert.equal(zoomSlice(pts, ['e1', 'e2']).length, 5);
});

test('brushRange orders the ends; one day is no range', () => {
  const days = pts.map((p) => p.day);
  assert.deepEqual(brushRange(days, 3, 1), ['d2', 'd4']);
  assert.equal(brushRange(days, 2, 2), null);
});

test('busiest takes the latest of a tie, and nothing from zeros', () => {
  assert.deepEqual(busiest([{ day: 'a', views: 5 }, { day: 'b', views: 9 }, { day: 'c', views: 9 }]), { day: 'c', views: 9 });
  assert.equal(busiest([{ day: 'a', views: 0 }, { day: 'b', views: 0 }]), null);
  assert.equal(busiest([]), null);
});

test('axisNumber trims a trailing .0 from thousands', () => {
  assert.equal(axisNumber(0), '0');
  assert.equal(axisNumber(500), '500');
  assert.equal(axisNumber(5000), '5,000');
  assert.equal(axisNumber(10000), '10K');
  assert.equal(axisNumber(12500), '12.5K');
  assert.equal(axisNumber(2000000), '2M');
});

test('spanLabel names the year only when the ends differ in year', () => {
  assert.equal(spanLabel('2026-12-03', '2026-12-08'), '3–8 Dec');
  assert.equal(spanLabel('2026-11-29', '2026-12-04'), '29 Nov – 4 Dec');
  assert.equal(spanLabel('2025-12-23', '2026-12-22'), '23 Dec 2025 – 22 Dec 2026');
  assert.equal(spanLabel('2026-12-05', '2026-12-05'), '5 Dec');
});

test('seriesFor only accepts the series for this selection and period', () => {
  const s = { kind: 'country' as const, key: 'DE', days: [{ day: 'a', views: 1 }, { day: 'b', views: 2 }], views: 3, prevViews: 1 };
  assert.equal(seriesFor({ kind: 'country', key: 'DE' }, s, 2), s);
  assert.equal(seriesFor({ kind: 'country', key: 'FR' }, s, 2), null);
  assert.equal(seriesFor({ kind: 'source', key: 'DE' }, s, 2), null);
  assert.equal(seriesFor({ kind: 'country', key: 'DE' }, s, 7), null);
  assert.equal(seriesFor({ kind: 'country', key: 'DE' }, null, 2), null);
  assert.equal(seriesFor(null, s, 2), null);
});
