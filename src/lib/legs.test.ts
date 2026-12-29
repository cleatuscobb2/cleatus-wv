import test from 'node:test';
import assert from 'node:assert/strict';
import { flight, halfway, legsOf, type LngLat } from './legs.ts';
import { WAYS, WAY_ICONS, WAY_LABELS, isWay } from '../data/ways.ts';

const near = (a: LngLat, b: LngLat, by = 0.01) => assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < by, `${a} is not ${b}`);

test('a flight starts and ends where it should and bows to its own left', () => {
  const east = flight([0, 0], [40, 0]);
  assert.deepEqual([east[0], east.at(-1)], [[0, 0], [40, 0]]);
  assert.ok(east[20][1] > 4, 'eastward bows north');
  const back = flight([40, 0], [0, 0]);
  assert.ok(back[20][1] < -4, 'and the way back bows south, so the two can be told apart');
});

test('a flight near the top of the world stays on the map', () => {
  for (const [lng, lat] of flight([-20, 80], [60, 82])) assert.ok(Number.isFinite(lng) && Math.abs(lat) < 90);
});

test('halfway along is by length, not by how many points there are', () => {
  near(halfway([[0, 0], [1, 0], [2, 0], [10, 0]]), [5, 0]);
  near(halfway([[3, 4], [3, 4]]), [3, 4]);
});

test('a leg into every stop but the first, each by its own way', () => {
  const stops = [{ from: 0, at: [100, 10] as LngLat }, { from: 2, at: [101, 10] as LngLat }, { from: 3, at: [103, 12] as LngLat }];
  const legs = legsOf(stops, [{ by: 'plane' }, { by: 'boat' }, { by: 'bus' }, {}]);
  assert.deepEqual(legs.map((l) => [l.i, l.by]), [[2, 'bus'], [3, null]]);
  assert.deepEqual(legs[0].coords, [[100, 10], [101, 10]]);
});

test('a road that was drawn is kept, whatever went along it', () => {
  const path: LngLat[] = [[75.6, 35.4], [75.7, 35.6]];
  const [leg] = legsOf([{ from: 0, at: [75.5, 35.3] }, { from: 1, at: [75.8, 35.7] }], [{}, { by: 'car', path }]);
  assert.deepEqual(leg.coords, [[75.5, 35.3], ...path, [75.8, 35.7]]);
});

test('across the date line it goes the short way round', () => {
  const [leg] = legsOf([{ from: 0, at: [170, 10] }, { from: 1, at: [-170, 10] }], [{}, { by: 'boat' }]);
  assert.deepEqual(leg.coords, [[170, 10], [190, 10]]);
});

test('every way has a name and an icon', () => {
  for (const w of WAYS) assert.ok(WAY_LABELS[w] && WAY_ICONS[w]);
  assert.ok(isWay('train') && !isWay('camel') && !isWay(null));
});
