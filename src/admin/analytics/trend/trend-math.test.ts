import { test } from 'node:test';
import assert from 'node:assert/strict';
import { niceMax, yTicks, dateTicks, linePath, nearestIndex, zoomSlice, brushRange, busiest, dateTickLabels, seriesFor, seriesState, MISMATCH, dayRows } from './trend-math.ts';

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

test('dateTickLabels names the year only when the days cross one', () => {
  const lab = (d: string) => d.slice(5);
  assert.deepEqual(dateTickLabels(['2026-12-01', '2026-12-02', '2026-12-03'], [0, 2], lab), ['12-01', '12-03']);
  const span = ['2025-12-30', '2025-12-31', '2026-01-01', '2026-01-02'];
  assert.deepEqual(dateTickLabels(span, [0, 1, 2, 3], lab), ['12-30 2025', '12-31', '01-01 2026', '01-02']);
  assert.deepEqual(dateTickLabels([], [0], lab), ['']);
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

test('seriesState never waits on a series that arrived but does not fit', () => {
  const de = { kind: 'country', key: 'DE' };
  const s = { kind: 'country', key: 'DE', days: [{ day: 'a' }, { day: 'b' }] };
  const base = { series: s, loading: false, error: null, for: de };
  assert.deepEqual(seriesState(de, base, 2), { series: s });
  assert.deepEqual(seriesState(de, base, 30), { error: MISMATCH });
  assert.deepEqual(seriesState(de, { ...base, loading: true }, 30), { wait: true });
  assert.deepEqual(seriesState(de, { ...base, error: 'nope' }, 30), { error: 'nope' });
  // The store still holds an earlier pick: wait for this one.
  assert.deepEqual(seriesState({ kind: 'country', key: 'FR' }, base, 2), { wait: true });
});

test('seriesState waits while the overview for the new period is still loading', () => {
  const de = { kind: 'country', key: 'DE' };
  const days = (n: number) => Array.from({ length: n }, (_, i) => ({ day: String(i) }));
  const s90 = { kind: 'country', key: 'DE', days: days(90) };
  const settled = { series: s90, loading: false, error: null, for: de };
  // The 90-day series landed first; the overview still holds the 30 days while 90 loads.
  assert.deepEqual(seriesState(de, settled, 30, true), { wait: true });
  // Both settled, the same length: draw.
  assert.deepEqual(seriesState(de, settled, 90, false), { series: s90 });
  // Both settled, different lengths: say so.
  assert.deepEqual(seriesState(de, settled, 30, false), { error: MISMATCH });
});

test('a single day is set beside the day before it', () => {
  assert.deepEqual(dayRows('2026-12-25', 12, 30), [
    { key: '2026-12-25', value: 12, label: '25 Dec, so far' },
    { key: '2026-12-24', value: 30, label: '24 Dec' },
  ]);
  // The day before New Year's Day is in the year before; nothing counted, or not a number, is 0.
  assert.deepEqual(dayRows('2027-01-01', Number.NaN, -3), [
    { key: '2027-01-01', value: 0, label: '1 Jan, so far' },
    { key: '2026-12-31', value: 0, label: '31 Dec' },
  ]);
});
