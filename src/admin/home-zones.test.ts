import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zonesFrom, nearHome, kmBetween, vetPosition, isAuto, WHY, type Zones } from './home-zones.ts';
import { countryOf } from '../lib/country-at.ts';

// Made-up zones a long way from anyone: two points in the middle of Kansas.
const Z = zonesFrom('38.5, -98.5, 30; 39.5 -97.0');
const NONE: Zones = { zones: [], bad: false };

test('zones are read from "lat,lng,km" parts, with a default radius', () => {
  assert.deepEqual(Z, { zones: [{ lat: 38.5, lng: -98.5, km: 30 }, { lat: 39.5, lng: -97, km: 25 }], bad: false });
  assert.deepEqual(zonesFrom(undefined), NONE);
  assert.deepEqual(zonesFrom('  '), NONE);
  assert.deepEqual(zonesFrom('38.5,-98.5,30\n39.5,-97,10').zones.length, 2);
});

test('a setting that cannot be read is marked bad, never quietly ignored', () => {
  for (const raw of ['home', '38.5', '38.5,-98.5,30,4', '95,-98.5', '38.5,-198', '38.5,-98.5,0', '38.5,-98.5,9000', '38.5,-98.5,30; nope',
    // Numbers to JavaScript, typing mistakes to everyone else.
    '0x26,-98.5', '38.5,-98.5,1e1', '38.5,-98.5,30km', '38.5,-98.5,Infinity']) {
    assert.equal(zonesFrom(raw).bad, true, raw);
  }
});

test('distance is measured over the ground', () => {
  assert.ok(Math.abs(kmBetween(0, 0, 0, 1) - 111.19) < 0.1);
  assert.ok(Math.abs(kmBetween(21.0285, 105.8542, 10.8231, 106.6297) - 1138) < 5);
  assert.equal(nearHome(Z.zones, 38.6, -98.4), true);
  assert.equal(nearHome(Z.zones, 38.5, -98.0), false); // about 43 km east
  assert.equal(nearHome(Z.zones, 39.6, -97.1), true);
});

test('only a position somebody chose escapes the stricter rules', () => {
  assert.equal(isAuto('typed'), false);
  assert.equal(isAuto('found'), false);
  for (const s of ['photo', 'device', undefined, null, '', 'TYPED', 'anything', 1, true]) assert.equal(isAuto(s), true, String(s));
});

test('a position inside a home zone is refused whatever its source', () => {
  assert.deepEqual(vetPosition(38.6, -98.4, { zones: Z, countryOf }), { ok: false, why: 'home' });
  assert.deepEqual(vetPosition(38.6, -98.4, { zones: Z, auto: true, countries: ['US'], countryOf }), { ok: false, why: 'home' });
});

test('with zones set, a chosen position anywhere else is fine', () => {
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: Z, countryOf }), { ok: true });
  assert.deepEqual(vetPosition(36.1, -112.1, { zones: Z, countryOf }), { ok: true }); // the Grand Canyon: measured, and far enough
});

test('a broken setting refuses every position', () => {
  const broken = zonesFrom('38.5,-98.5,30; nope');
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: broken, countryOf }), { ok: false, why: 'config' });
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: broken, auto: true, countries: ['VN'], countryOf }), { ok: false, why: 'config' });
});

test('something that is not a position is refused before anything else', () => {
  for (const [lat, lng] of [[NaN, NaN], [NaN, 10], [91, 10], [10, 181], [Infinity, 0]]) {
    assert.deepEqual(vetPosition(lat, lng, { zones: Z, countryOf }), { ok: false, why: 'invalid' });
    assert.deepEqual(vetPosition(lat, lng, { zones: NONE, countryOf }), { ok: false, why: 'invalid' });
  }
});

test('a position nobody chose must be in one of the trip’s countries', () => {
  const trip = { zones: Z, auto: true, countries: ['VN', 'HK', 'TW'], countryOf };
  assert.deepEqual(vetPosition(21.0285, 105.8542, trip), { ok: true }); // Hanoi
  assert.deepEqual(vetPosition(22.3193, 114.1694, trip), { ok: true }); // Hong Kong
  assert.deepEqual(vetPosition(25.033, 121.5654, trip), { ok: true }); // Taipei
  assert.deepEqual(vetPosition(37.4602, 126.4407, trip), { ok: false, why: 'elsewhere' }); // a layover
  assert.deepEqual(vetPosition(36.1, -112.1, trip), { ok: false, why: 'elsewhere' }); // still in the US
  assert.deepEqual(vetPosition(15, 115, trip), { ok: false, why: 'elsewhere' }); // at sea
  // A trip whose countries couldn't be told lets nothing automatic through…
  assert.deepEqual(vetPosition(21.0285, 105.8542, { ...trip, countries: [] }), { ok: false, why: 'elsewhere' });
  // …while no trip at all (a picture on its own) leaves only the home rules.
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: Z, auto: true, countryOf }), { ok: true });
});

test('with no home zone set, every position in the home country is refused — chosen or not', () => {
  for (const auto of [false, true]) {
    assert.deepEqual(vetPosition(36.1, -112.1, { zones: NONE, auto, countryOf }), { ok: false, why: 'unguarded' });
    assert.deepEqual(vetPosition(36.1, -112.1, { zones: NONE, auto, countries: ['US', 'CA'], countryOf }), { ok: false, why: 'unguarded' });
    assert.deepEqual(vetPosition(61.2, -149.9, { zones: NONE, auto, countryOf }), { ok: false, why: 'unguarded' }); // Alaska is the US too
  }
  // Abroad it is measured against nothing, and allowed.
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: NONE, countryOf }), { ok: true });
  assert.deepEqual(vetPosition(51.18, -115.57, { zones: NONE, auto: true, countries: ['US', 'CA'], countryOf }), { ok: true }); // Banff
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: NONE, auto: true, countryOf }), { ok: true });
  // At sea nobody can say whose it is: a chosen one passes, one nobody chose does not.
  assert.deepEqual(vetPosition(15, 115, { zones: NONE, countryOf }), { ok: true });
  assert.deepEqual(vetPosition(15, 115, { zones: NONE, auto: true, countryOf }), { ok: false, why: 'unguarded' });
  // With a zone set, the same US fix is measured instead of refused.
  assert.deepEqual(vetPosition(36.1, -112.1, { zones: Z, auto: true, countries: ['US'], countryOf }), { ok: true });
});

test('on a coast, the trip’s neighbours cannot outvote the home country', () => {
  // Made-up lookups: a point that is the home country when asked plainly, or when leaning that way,
  // and a neighbour's when the trip's own countries are preferred.
  const plainHome = (_lng: number, _lat: number, prefer: string[] = []) => (prefer.includes('CA') ? 'CA' : 'US');
  const leanHome = (_lng: number, _lat: number, prefer: string[] = []) => (prefer.includes('US') ? 'US' : prefer.includes('MX') ? 'MX' : null);
  assert.deepEqual(vetPosition(48, -123, { zones: NONE, auto: true, countries: ['CA'], countryOf: plainHome }), { ok: false, why: 'unguarded' });
  assert.deepEqual(vetPosition(32, -117, { zones: NONE, auto: true, countries: ['MX'], countryOf: leanHome }), { ok: false, why: 'unguarded' });
  assert.deepEqual(vetPosition(32, -117, { zones: NONE, countries: ['MX'], countryOf: leanHome }), { ok: false, why: 'unguarded' });
});

test('no message says where home is', () => {
  for (const msg of Object.values(WHY)) assert.ok(!/\d/.test(msg), msg);
});
