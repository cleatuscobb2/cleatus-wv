import { test } from 'node:test';
import assert from 'node:assert/strict';
import { zonesFrom, nearHome, kmBetween, vetPosition, homeSafe, WHY, type Zones } from './home-zones.ts';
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
  for (const raw of ['home', '38.5', '38.5,-98.5,30,4', '95,-98.5', '38.5,-198', '38.5,-98.5,0', '38.5,-98.5,9000', '38.5,-98.5,30; nope']) {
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

test('a position inside a home zone is refused whatever its source', () => {
  assert.deepEqual(vetPosition(38.6, -98.4, { zones: Z }), { ok: false, why: 'home' });
  assert.deepEqual(vetPosition(38.6, -98.4, { zones: Z, auto: true, countries: ['US'], countryOf }), { ok: false, why: 'home' });
  assert.throws(() => homeSafe({ name: 'Somewhere', lat: 38.6, lng: -98.4 }, Z), new RegExp(WHY.home.slice(0, 30)));
});

test('a chosen position anywhere else is fine, zones or no zones', () => {
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: Z }), { ok: true });
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: NONE }), { ok: true });
  assert.deepEqual(vetPosition(36.1, -112.1, { zones: NONE }), { ok: true }); // typed in by hand: theirs to choose
  const place = { name: 'Hanoi', lat: 21.0285, lng: 105.8542 };
  assert.equal(homeSafe(place, Z), place);
  assert.equal(homeSafe({ name: 'On the night train' }, Z).name, 'On the night train');
  assert.equal(homeSafe(null, Z), null);
});

test('a broken setting refuses every position', () => {
  const broken = zonesFrom('38.5,-98.5,30; nope');
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: broken }), { ok: false, why: 'config' });
  assert.throws(() => homeSafe({ name: 'Hanoi', lat: 21.0285, lng: 105.8542 }, broken), /HOME_ZONES/);
});

test('the phone’s own fix must be in one of the trip’s countries', () => {
  const trip = { zones: Z, auto: true, countries: ['VN', 'HK', 'TW'], countryOf };
  assert.deepEqual(vetPosition(21.0285, 105.8542, trip), { ok: true }); // Hanoi
  assert.deepEqual(vetPosition(22.3193, 114.1694, trip), { ok: true }); // Hong Kong
  assert.deepEqual(vetPosition(25.033, 121.5654, trip), { ok: true }); // Taipei
  assert.deepEqual(vetPosition(37.4602, 126.4407, trip), { ok: false, why: 'elsewhere' }); // a layover
  assert.deepEqual(vetPosition(36.1, -112.1, trip), { ok: false, why: 'elsewhere' }); // still in the US
  assert.deepEqual(vetPosition(15, 115, trip), { ok: false, why: 'elsewhere' }); // at sea
});

test('with no home zone set, an automatic fix in the home country is refused', () => {
  const us = { zones: NONE, auto: true, countries: ['US', 'CA'], countryOf };
  assert.deepEqual(vetPosition(36.1, -112.1, us), { ok: false, why: 'unguarded' });
  assert.deepEqual(vetPosition(51.18, -115.57, us), { ok: true }); // Banff: not the home country
  // With a zone set, the same fix is measured instead of refused.
  assert.deepEqual(vetPosition(36.1, -112.1, { ...us, zones: Z }), { ok: true });
  // No trip to go by (a standalone picture): the home-country rule still holds.
  assert.deepEqual(vetPosition(36.1, -112.1, { zones: NONE, auto: true, countryOf }), { ok: false, why: 'unguarded' });
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: NONE, auto: true, countryOf }), { ok: true });
  // And with no way to tell the country at all, it is refused.
  assert.deepEqual(vetPosition(21.0285, 105.8542, { zones: NONE, auto: true }), { ok: false, why: 'unguarded' });
});

test('no message says where home is', () => {
  for (const msg of Object.values(WHY)) assert.ok(!/\d/.test(msg), msg);
});
