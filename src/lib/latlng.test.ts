import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLatLng, looksLikePosition } from './latlng.ts';

const near = (got: { lat: number; lng: number } | null, lat: number, lng: number) => {
  assert.ok(got, 'expected a position');
  assert.ok(Math.abs(got.lat - lat) < 1e-4 && Math.abs(got.lng - lng) < 1e-4, JSON.stringify(got));
};

test('two plain numbers, latitude first, however they are separated', () => {
  near(parseLatLng('21.0285, 105.8542'), 21.0285, 105.8542);
  near(parseLatLng('21.0285,105.8542'), 21.0285, 105.8542);
  near(parseLatLng('  21.0285   105.8542 '), 21.0285, 105.8542);
  near(parseLatLng('(21.0285, 105.8542)'), 21.0285, 105.8542);
  near(parseLatLng('-41.1335; -71.3103'), -41.1335, -71.3103);
  near(parseLatLng('35, 76'), 35, 76);
});

test('compass letters set the sign, and the order when it is longitude first', () => {
  near(parseLatLng('21.0285° N, 105.8542° E'), 21.0285, 105.8542);
  near(parseLatLng('N 21.0285 E 105.8542'), 21.0285, 105.8542);
  near(parseLatLng('41.1335 S 71.3103 W'), -41.1335, -71.3103);
  near(parseLatLng('105.8542 E, 21.0285 N'), 21.0285, 105.8542);
  near(parseLatLng('71.3103°W 41.1335°S'), -41.1335, -71.3103);
});

test('degrees, minutes and seconds as a phone shows them', () => {
  near(parseLatLng(`21°01'42.6"N 105°51'15.1"E`), 21.0285, 105.8542);
  near(parseLatLng('21° 1′ 42.6″ N, 105° 51′ 15.1″ E'), 21.0285, 105.8542);
  near(parseLatLng(`41°8'0.6"S 71°18'37.1"W`), -41.1335, -71.3103);
  near(parseLatLng(`35° 52.5' N, 76° 30.8' E`), 35.875, 76.5133);
});

test('a decimal comma is read when the pair is split by a space', () => {
  near(parseLatLng('21,0285 105,8542'), 21.0285, 105.8542);
});

test('a pasted maps link gives up its position', () => {
  near(parseLatLng('https://www.google.com/maps/@21.0285,105.8542,15z'), 21.0285, 105.8542);
  near(parseLatLng('https://www.google.com/maps/place/Hanoi/@21.02,105.80,12z/data=!3m1!4b1!4m6!3m5!8m2!3d21.0285!4d105.8542'), 21.0285, 105.8542);
  near(parseLatLng('https://maps.google.com/?q=-41.1335,-71.3103'), -41.1335, -71.3103);
  near(parseLatLng('https://www.openstreetmap.org/?mlat=21.0285&mlon=105.8542#map=12/21.0285/105.8542'), 21.0285, 105.8542);
  near(parseLatLng('https://www.openstreetmap.org/#map=12/21.0285/105.8542'), 21.0285, 105.8542);
  near(parseLatLng('geo:21.0285,105.8542'), 21.0285, 105.8542);
  assert.equal(parseLatLng('https://maps.app.goo.gl/AbCdEf123'), null);
});

test('anything it cannot be sure of is refused, not guessed', () => {
  for (const bad of ['', 'Hanoi', '21.0285', '21.0285, ', '91, 10', '10, 181', '21.0285, 105.8542, 15', 'N 21 N 105',
    '21 N, 105 N', '-21 S, 105 E', `21°61'00"N 105°00'00"E`, '21.5°30\'N 105°E', 'abc, def', '1e3, 2', '21..02, 105']) {
    assert.equal(parseLatLng(bad), null, bad);
  }
  assert.equal(parseLatLng('x'.repeat(500)), null);
});

test('a link is read only where it marks one exact spot', () => {
  // Directions: two ends and a view, and none of them is "the place".
  assert.equal(parseLatLng('https://www.google.com/maps/dir/21.0285,105.8542/10.8231,106.6297/@15.93,106.24,6z/data=!4m2!4m1!3e0'), null);
  assert.equal(parseLatLng('https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=21.02%2C105.85%3B10.82%2C106.62#map=6/15.9/106.2'), null);
  // A place link whose pin is missing says only where the map was.
  assert.equal(parseLatLng('https://www.google.com/maps/place/Hanoi/@21.0287,105.8497,14z'), null);
  assert.equal(parseLatLng('https://www.google.com/maps/search/coffee/@21.0287,105.8497,14z'), null);
  // Words that happen to hold a comma and digits.
  assert.equal(parseLatLng('https://www.google.com/maps/search/?api=1&query=1,000+Islands'), null);
  assert.equal(parseLatLng('https://maps.google.com/?q=10,000+Lakes+Brewing'), null);
  assert.equal(parseLatLng('https://maps.google.com/?q=12,5+rue+de+la+Paix'), null);
  assert.equal(parseLatLng('https://maps.google.com/?q=10,000'), null);
  // A search with a view beside it: the view is not the place.
  assert.equal(parseLatLng('https://maps.google.com/maps?q=Hanoi&ll=21.02,105.85'), null);
  // Somebody else's site.
  assert.equal(parseLatLng('https://example.com/@12.5,34.5/profile'), null);
  assert.equal(parseLatLng('https://example.com/?q=12.5,34.5'), null);
  // Cut short: a number that has lost its decimals is not that number.
  assert.equal(parseLatLng('https://www.google.com/maps/place/X/@21.02,105.80,12z/data=!8m2!3d21.0286669!4d10'), null);
  assert.equal(parseLatLng('https://www.openstreetmap.org/#map=12/21.0285/105'), null);
  assert.equal(parseLatLng(`https://www.google.com/maps/@21.0285,105.8542,15z?x=${'y'.repeat(4000)}`), null);
});

test('the other shapes a maps link takes', () => {
  near(parseLatLng('https://www.google.com/maps/search/?api=1&query=21.0285%2C105.8542'), 21.0285, 105.8542);
  near(parseLatLng('https://www.google.com/maps?q=loc:21.0285,105.8542'), 21.0285, 105.8542);
  near(parseLatLng('https://maps.google.com/maps?ll=21.0285,105.8542&z=15'), 21.0285, 105.8542);
  near(parseLatLng('https://maps.apple.com/?ll=21.0285,105.8542&q=Dropped%20Pin'), 21.0285, 105.8542);
  near(parseLatLng('https://maps.apple.com/place?coordinate=21.0285,105.8542&name=Somewhere'), 21.0285, 105.8542);
  assert.equal(parseLatLng('https://maps.apple.com/?q=coffee&ll=21.0285,105.8542'), null);
  assert.equal(parseLatLng('https://maps.apple.com/?daddr=21.0285,105.8542'), null);
});

test('one coordinate is never read as two', () => {
  for (const bad of [`21° 1' 42.6"`, '35° 52.5', `35° 52.5'`, `21° 1' 105° 51'`.slice(0, 6), '21° 105', `21°01'42.6" 105`]) {
    assert.equal(parseLatLng(bad), null, bad);
  }
  // Marked the same way on both sides, it is a pair.
  near(parseLatLng('21° 105°'), 21, 105);
});

test('text that is, or hides, a position is told from the name of a place', () => {
  const positions = [
    '21.0285, 105.8542', '21.0285 105.8542', 'at 21.0285, 105.8542 or so', '21,0285; 105,8542',
    '21.0285° N, 105.8542° E', 'N 21.0285 E 105.8542', '21°01′42″N 105°51′15″E', 'camp at 21° 1\' N, 105° 51\' E',
    '21 105', '-33.86, 151.21',
    'https://www.google.com/maps/place/x/@21.03,105.85,15z', 'https://maps.app.goo.gl/AbCdEf123', 'geo:21.0285,105.8542',
    'maps.app.goo.gl/AbCdEf123', 'www.google.com/maps?q=21.0285,105.8542', 'osm.org/go/abc', 'see ftp://example.org/x',
    '7PH7XVH4+8P', '7PH7XVH4+8P Hanoi', 'XVH4+8P, Hanoi',
  ];
  for (const t of positions) assert.equal(looksLikePosition(t), true, t);
  const names = [
    'Hanoi', 'Hoan Kiem Lake', 'Concordia, Kyoto', 'K2 Base Camp', 'Camp 2', 'Route 66', 'Area 51', 'Highway 1, km 30',
    'St. John’s', 'Mt. Fuji 5th Station', 'Ha Long Bay (day 3)', 'Café 43', 'Pier 39, San Francisco', '5300 m camp',
    'Tower 2.5 km north', 'Hut at 40° below', 'C++ Café', 'A+B Hostel', '', '   ',
  ];
  for (const t of names) assert.equal(looksLikePosition(t), false, t);
  // Nothing here is slow, even on the longest text the box takes.
  const long = ('12.34 ' + 'x'.repeat(40)).repeat(80).slice(0, 3999);
  const t0 = performance.now();
  looksLikePosition(long); looksLikePosition('1'.repeat(3999)); looksLikePosition('°'.repeat(3999)); looksLikePosition(('a.' ).repeat(1999));
  assert.ok(performance.now() - t0 < 200, `took ${performance.now() - t0} ms`);
});
