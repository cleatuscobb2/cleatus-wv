import { test } from 'node:test';
import assert from 'node:assert/strict';
import { focusTrip, reading, trail, lastPlace, fmtCoords, needleTurn, type EntryLike } from './now.ts';
import { locator } from './locator.ts';

const day = (d: string) => new Date(`${d}T00:00:00Z`);
const trip = (id: string, a: string, b: string) => ({ id, data: { dateStart: day(a), dateEnd: day(b) } });
const entry = (id: string, date: string, data: Partial<EntryLike['data']> = {}): EntryLike =>
  ({ id, data: { title: id, date: day(date), meters: {}, ...data } });

const TRIPS = [trip('japan', '2022-12-20', '2023-01-05'), trip('k2', '2024-08-01', '2024-09-14'), trip('vietnam', '2026-12-23', '2027-01-06')];

test('the trip under way leads; its last day still counts', () => {
  assert.deepEqual(focusTrip(TRIPS, new Date('2026-12-23T00:00:00Z')), { trip: TRIPS[2], away: true });
  assert.deepEqual(focusTrip(TRIPS, new Date('2027-01-06T23:59:00Z')), { trip: TRIPS[2], away: true });
});

test('between trips the latest one that has started leads, never one still to come', () => {
  assert.deepEqual(focusTrip(TRIPS, new Date('2026-12-22T23:59:00Z')), { trip: TRIPS[1], away: false });
  assert.deepEqual(focusTrip(TRIPS, new Date('2027-01-07T00:00:00Z')), { trip: TRIPS[2], away: false });
  assert.equal(focusTrip(TRIPS, new Date('2020-01-01T00:00:00Z')), null);
});

test('a meter reads from the latest entry that rated it, and averages the ones that did', () => {
  const entries = [
    entry('c', '2026-12-26', { meters: { stress: 1 } }),
    entry('a', '2026-12-24', { meters: { fun: 3, stress: 2 } }),
    entry('b', '2026-12-25', { meters: { fun: 2 } }),
    entry('d', '2026-12-27'),
  ];
  const fun = reading(entries, 'fun');
  assert.deepEqual([fun.latest?.level, fun.latest?.entry.id, fun.average, fun.rated], [2, 'b', 2.5, 2]);
  const stress = reading(entries, 'stress');
  assert.deepEqual([stress.latest?.level, stress.latest?.entry.id, stress.average, stress.rated], [1, 'c', 1.5, 2]);
  assert.deepEqual(reading(entries, 'awe'), { latest: null, average: null, rated: 0 });
  // "none" is a rating, not a blank.
  assert.equal(reading([entry('z', '2026-12-24', { meters: { stress: 0 } })], 'stress').latest?.level, 0);
});

test('the trail is the pinned entries in order, and staying put is one stop', () => {
  const entries = [
    entry('hue', '2026-12-28', { location: { name: 'Hue', lat: 16.4637, lng: 107.5909 } }),
    entry('hanoi-1', '2026-12-24', { location: { name: 'Hanoi', lat: 21.0285, lng: 105.8542 } }),
    entry('hanoi-2', '2026-12-25', { location: { name: 'Hanoi Old Quarter', lat: 21.0285, lng: 105.8542 } }),
    entry('somewhere', '2026-12-26', { location: { name: 'On the night train' } }),
    entry('nowhere', '2026-12-27'),
  ];
  assert.deepEqual(trail(entries).map((s) => [s.name, s.entry.id]), [['Hanoi Old Quarter', 'hanoi-2'], ['Hue', 'hue']]);
  assert.deepEqual(trail([entry('x', '2026-12-24')]), []);
});

test('the trail remembers what they came through, and only on the way in', () => {
  const via = [{ lat: 10.17, lng: 103.99 }, { lat: 16.04, lng: 108.2 }];
  const at = { name: 'Hoi An', lat: 15.88, lng: 108.32 };
  const [hanoi, hoiAn, ...rest] = trail([
    entry('hanoi', '2026-12-29', { location: { name: 'Hanoi', lat: 21.03, lng: 105.85 } }),
    entry('hoi-an', '2026-12-30', { location: at, via }),
    entry('hoi-an-2', '2026-12-31', { location: at }),
  ]);
  assert.deepEqual([hanoi.via, hoiAn.via, rest.length], [[], [[103.99, 10.17], [108.2, 16.04]], 0]);
  assert.equal(hoiAn.entry.id, 'hoi-an-2');
  // A day out and back is still the one place, by way of it.
  const [stay, ...more] = trail([entry('a', '2026-12-30', { location: at, via: [via[1]] }), entry('b', '2026-12-31', { location: at, via: [via[0]] })]);
  assert.deepEqual([stay.via, more.length], [[[108.2, 16.04], [108.32, 15.88], [103.99, 10.17]], 0]);
});

test('where they are now is the latest place an entry names, pinned or not', () => {
  const pinned = entry('hanoi', '2026-12-24', { location: { name: 'Hanoi', lat: 21.0285, lng: 105.8542 } });
  const named = entry('train', '2026-12-26', { location: { name: 'On the night train' } });
  assert.equal(lastPlace([named, pinned, entry('later', '2026-12-27')])?.name, 'On the night train');
  assert.equal(lastPlace([pinned])?.lat, 21.0285);
  assert.equal(lastPlace([entry('x', '2026-12-24')]), null);
});

test('coordinates read to the hundredth of a degree with their hemispheres', () => {
  assert.equal(fmtCoords(21.0285, 105.8542), '21.03° N, 105.85° E');
  assert.equal(fmtCoords(-41.1335, -71.3103), '41.13° S, 71.31° W');
});

test('the needle sits in the middle of its quarter of the dial', () => {
  assert.deepEqual([0, 1, 2, 3].map(needleTurn), [-67.5, -22.5, 22.5, 67.5]);
  assert.equal(needleTurn(1.5), 0);
  assert.equal(needleTurn(9), 67.5);
});

test('the little map frames the trip and puts each stop inside it', () => {
  const hanoi: [number, number] = [105.8542, 21.0285];
  const saigon: [number, number] = [106.6297, 10.8231];
  const map = locator(['VN', 'HK', 'TW'], [hanoi, saigon]);
  assert.ok(map.trip.startsWith('M') && map.land.startsWith('M'));
  assert.equal(map.dots.length, 2);
  for (const [x, y] of map.dots) assert.ok(x > 0 && x < map.w && y > 0 && y < map.h, `${x},${y}`);
  // North is up, and Saigon is south and a little east of Hanoi.
  assert.ok(map.dots[1][1] > map.dots[0][1] && map.dots[1][0] > map.dots[0][0]);
  assert.match(map.route, /^M[\d.]+,[\d.]+L[\d.]+,[\d.]+$/);
  // No stops yet: the countries alone, and no line.
  const bare = locator(['VN', 'HK', 'TW'], []);
  assert.equal(bare.route, '');
  assert.deepEqual(bare.dots, []);
  assert.ok(bare.trip.length > 100);
});

test('a layover bends the line on the little map, and is not one of the places', () => {
  const stops: [number, number][] = [[105.85, 21.03], [108.32, 15.88]];
  const phuQuoc: [number, number] = [103.99, 10.17];
  const map = locator(['VN'], stops, [[], [phuQuoc]]);
  assert.equal(map.dots.length, 2);
  assert.equal(map.via.length, 1);
  assert.equal(map.route, `M${[map.dots[0], map.via[0], map.dots[1]].map((d) => d.join(',')).join('L')}`);
  assert.ok(map.via[0][1] > map.dots[1][1], 'Phu Quoc is south of Hoi An');
  // One outside the trip's countries is kept in the picture too.
  const seoul = locator(['VN'], stops, [[], [[126.44, 37.46]]]);
  assert.ok(seoul.via[0][0] < seoul.w && seoul.via[0][1] > 0);
  assert.deepEqual(locator(['VN'], stops).via, []);
});

test('the little map copes with a stop outside the trip, a date-line country and a single city', () => {
  const layover = locator(['VN'], [[105.8542, 21.0285], [126.4407, 37.4602]]);
  for (const [x, y] of layover.dots) assert.ok(x > 0 && x < layover.w && y > 0 && y < layover.h);
  const fiji = locator(['FJ'], [[178.4419, -18.1416]]);
  assert.ok(fiji.trip.length > 20);
  assert.ok(fiji.dots[0][0] > 0 && fiji.dots[0][0] < fiji.w);
  const city = locator(['HK'], [[114.1694, 22.3193]]);
  assert.ok(city.land.length > 100, 'a city is shown with the coast around it, not as a blank square');
});

test('a map with nothing to fit still comes out as a drawing', () => {
  // A country too small for the outlines, with one pin: there is no shape and no spread to frame.
  for (const countries of [['GI'], ['TV'], [], ['ZZ']]) {
    const one = locator(countries, [[-5.35, 36.14]]);
    assert.ok(!/NaN|Infinity/.test(one.land + one.trip + one.route), `${countries} drew NaN`);
    assert.equal(one.dots.length, 1);
    const [x, y] = one.dots[0];
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Math.abs(x - one.w / 2) < 1 && Math.abs(y - one.h / 2) < 1, `${countries}: ${x},${y}`);
    assert.ok(one.land.length > 100 && one.land.length < 200_000, `${countries}: ${one.land.length}`);
  }
  // The same pin twice over, and no pin at all.
  const twice = locator([], [[105.85, 21.03], [105.85, 21.03]]);
  assert.ok(!/NaN|Infinity/.test(twice.land + twice.route) && twice.dots.every((d) => d.every(Number.isFinite)));
  const none = locator(['GI'], []);
  assert.ok(!/NaN|Infinity/.test(none.land + none.trip));
});
