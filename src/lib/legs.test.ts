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

test('a layover is a leg of its own, and the last leg is the way they got here', () => {
  const hanoi: LngLat = [105.85, 21.03], hoiAn: LngLat = [108.32, 15.88];
  const via = [{ lat: 10.17, lng: 103.99, by: 'plane' as const }, { lat: 16.04, lng: 108.2, by: 'plane' as const }];
  const legs = legsOf([{ from: 0, at: hanoi }, { from: 1, at: hoiAn }], [{}, { by: 'car', via }]);
  assert.deepEqual(legs.map((l) => [l.i, l.by]), [[1, 'plane'], [1, 'plane'], [1, 'car']]);
  // Each starts where the one before it ended.
  assert.deepEqual([legs[0].coords[0], legs[0].coords.at(-1)], [hanoi, [103.99, 10.17]]);
  assert.deepEqual([legs[1].coords[0], legs[1].coords.at(-1)], [[103.99, 10.17], [108.2, 16.04]]);
  assert.deepEqual(legs[2].coords, [[108.2, 16.04], hoiAn]);
});

test('a drawn road goes with the last leg, and a stop nobody said how they reached is unsaid', () => {
  const path: LngLat[] = [[2.5, 0]];
  const legs = legsOf([{ from: 0, at: [0, 0] }, { from: 1, at: [3, 0] }], [{}, { by: 'bus', path, via: [{ lat: 0, lng: 2 }] }]);
  assert.deepEqual(legs.map((l) => [l.by, l.coords]), [[null, [[0, 0], [2, 0]]], ['bus', [[2, 0], [2.5, 0], [3, 0]]]]);
});

test('a trip can open on the way in: from the first stop it names, never from home', () => {
  const legs = legsOf([{ from: 0, at: [121.56, 25.04] }], [{ by: 'plane', via: [{ lat: 35.55, lng: 139.78, by: 'plane' }] }]);
  assert.deepEqual(legs.map((l) => [l.i, l.by, l.coords[0]]), [[0, 'plane', [139.78, 35.55]]]);
  assert.deepEqual(legsOf([{ from: 0, at: [1, 1] }], [{ by: 'plane' }]), []);
});

test('a day out from where they were staying goes there and back', () => {
  const [hanoi, hue]: LngLat[] = [[105.85, 21.03], [107.59, 16.46]];
  const via = [{ lat: 20.25, lng: 105.97, by: 'bus' as const }];
  const legs = legsOf([{ from: 0, at: hanoi }, { from: 3, at: hue }], [{}, { by: 'car', via }, { by: 'boat' }, { by: 'train' }]);
  assert.deepEqual(legs.map((l) => [l.i, l.by, l.coords[0], l.coords.at(-1)]), [
    [1, 'bus', hanoi, [105.97, 20.25]], [1, 'car', [105.97, 20.25], hanoi], [3, 'train', hanoi, hue],
  ]);
});

test('a journey over the date line by way of a layover stays in one piece', () => {
  const legs = legsOf([{ from: 0, at: [170, 10] }, { from: 1, at: [175, 0] }], [{}, { by: 'boat', via: [{ lat: 10, lng: -175, by: 'boat' }] }]);
  assert.deepEqual(legs.map((l) => l.coords), [[[170, 10], [185, 10]], [[185, 10], [175, 0]]]);
});

test('every way has a name and an icon', () => {
  for (const w of WAYS) assert.ok(WAY_LABELS[w] && WAY_ICONS[w]);
  assert.ok(isWay('train') && !isWay('camel') && !isWay(null));
});
