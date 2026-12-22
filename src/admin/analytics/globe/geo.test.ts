import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { GLOBE, dotsGeoJSON, fitZoom, pageDots, siteDots } from './geo.ts';
import type { Centroids, Dot } from './geo.ts';
import type { City } from '../types.ts';

const centroids: Centroids = JSON.parse(readFileSync(new URL('./centroids.json', import.meta.url), 'utf8'));
const berlin: City = { cc: 'DE', region: 'BE', city: 'Berlin', lat: 52.52, lng: 13.4, value: 30 };
const byLabel = (dots: Dot[], label: string) => dots.find((d) => d.label === label);

test('centroids.json is sane', () => {
  const keys = Object.keys(centroids);
  assert.ok(keys.length >= 200, `${keys.length} countries`);
  const [lng, lat] = centroids.DE;
  assert.ok(Math.abs(lng - 10.36) <= 1 && Math.abs(lat - 51.05) <= 1, `DE at ${centroids.DE}`);
  for (const [cc, [x, y]] of Object.entries(centroids)) {
    assert.ok(x >= -180 && x <= 180, `${cc} lng ${x}`);
    assert.ok(y >= -90 && y <= 90, `${cc} lat ${y}`);
  }
});

test('siteDots puts the rest of a country at its middle', () => {
  const dots = siteDots([berlin], [{ key: 'DE', value: 50 }, { key: 'FR', value: 10 }, { key: 'ZZ', value: 5 }], centroids);
  assert.equal(dots.length, 3);
  const city = byLabel(dots, 'Berlin, BE');
  assert.deepEqual(city, { cc: 'DE', kind: 'city', label: 'Berlin, BE', place: 'Germany', value: 30, lng: 13.4, lat: 52.52 });
  const de = dots.find((d) => d.cc === 'DE' && d.kind === 'country');
  assert.deepEqual(de, { cc: 'DE', kind: 'country', label: 'Germany', place: 'City not known', value: 20, lng: centroids.DE[0], lat: centroids.DE[1] });
  const fr = dots.find((d) => d.cc === 'FR');
  assert.equal(fr?.kind, 'country');
  assert.equal(fr?.value, 10);
  // ZZ has no centroid, so no dot.
  assert.equal(dots.some((d) => d.cc === 'ZZ'), false);
  // A country whose cities add up to its total gets no country dot.
  const whole = siteDots([berlin], [{ key: 'DE', value: 30 }], centroids);
  assert.deepEqual(whole.map((d) => d.kind), ['city']);
  assert.deepEqual(siteDots([], [], centroids), []);
});

test('siteDots never draws a zero or a broken number', () => {
  const dots = siteDots([{ ...berlin, value: 0 }], [{ key: 'DE', value: 0 }, { key: 'FR', value: NaN }], centroids);
  assert.deepEqual(dots, []);
});

test("pageDots matches the page's cities to known coordinates", () => {
  const detail = { countries: [{ key: 'DE', value: 7 }], cities: [{ key: 'Berlin, DE', value: 4 }, { key: 'Nowhere, DE', value: 1 }] };
  const dots = pageDots(detail, [berlin], centroids);
  assert.equal(dots.length, 2);
  const city = dots.find((d) => d.kind === 'city');
  assert.deepEqual(city, { cc: 'DE', kind: 'city', label: 'Berlin, BE', place: 'Germany', value: 4, lng: 13.4, lat: 52.52 });
  const de = dots.find((d) => d.kind === 'country');
  assert.equal(de?.value, 3);
  assert.deepEqual([de?.lng, de?.lat], centroids.DE);
});

test('pageDots splits a city key at its last comma', () => {
  const odd: City = { cc: 'US', region: 'DC', city: 'Washington, D.C.', lat: 38.9, lng: -77.04, value: 9 };
  const dots = pageDots({ countries: [{ key: 'US', value: 2 }], cities: [{ key: 'Washington, D.C., US', value: 2 }] }, [odd], centroids);
  assert.deepEqual(dots.map((d) => [d.kind, d.value]), [['city', 2]]);
});

test('dotsGeoJSON marks the selected country and draws it last', () => {
  const dots = siteDots([berlin], [{ key: 'DE', value: 50 }, { key: 'FR', value: 10 }, { key: 'VN', value: 40 }], centroids);
  const sel = dotsGeoJSON(dots, 'DE');
  assert.equal(sel.type, 'FeatureCollection');
  assert.equal(sel.features.length, dots.length);
  const states = sel.features.map((f) => [f.properties?.cc, f.properties?.state]);
  const firstSel = states.findIndex(([, s]) => s === 'sel');
  assert.ok(firstSel > 0);
  assert.ok(states.slice(firstSel).every(([cc, s]) => cc === 'DE' && s === 'sel'));
  assert.ok(states.slice(0, firstSel).every(([cc, s]) => cc !== 'DE' && s === 'dim'));
  const all = dotsGeoJSON(dots, null);
  assert.ok(all.features.every((f) => f.properties?.state === 'all'));
  const f = all.features[0];
  assert.equal(f.geometry.type, 'Point');
  assert.deepEqual(f.geometry.coordinates, [dots[0].lng, dots[0].lat]);
});

test('the globe lets the page scroll on a phone', () => {
  assert.equal(GLOBE.cooperativeGestures, true);
  assert.deepEqual(GLOBE.center, [-30, 25]);
  assert.equal(GLOBE.zoom, 1.3);
});

test('fitZoom keeps the whole globe in a small frame and never zooms past GLOBE.zoom', () => {
  assert.equal(fitZoom(750, 544), GLOBE.zoom);
  const phone = fitZoom(311, 320);
  assert.ok(phone < GLOBE.zoom && phone > 0.5, String(phone));
  assert.equal(fitZoom(0, 0), GLOBE.zoom);
});

test("Australia's centroid is on the mainland, not Ashmore Reef", () => {
  const au = centroids.AU;
  assert.ok(au[0] > 115 && au[0] < 153 && au[1] > -38 && au[1] < -12, JSON.stringify(au));
  assert.ok(au[1] < -15, 'not the reef at -12.4');
});
