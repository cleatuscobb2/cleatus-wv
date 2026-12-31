import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkPosition, homeSafe, homeZones, HomeRefusal, stopsSafe } from './home-guard.ts';
import { WHY } from './home-zones.ts';

// The laptop's own list of homes must not leak into these: point it at a folder that isn't there.
process.env.IG_WORK = 'Z:/no/such/folder';
const set = (zones: string | undefined) => { if (zones == null) delete process.env.HOME_ZONES; else process.env.HOME_ZONES = zones; };
// Made-up zones a long way from anyone: two points in the middle of Kansas.
const KANSAS = '38.5,-98.5,30; 39.5,-97.0';
const HANOI = { name: 'Hanoi', lat: 21.0285, lng: 105.8542 };
const NEAR = { name: 'Somewhere', lat: 38.6, lng: -98.4 };
const CANYON = { name: 'Grand Canyon', lat: 36.1, lng: -112.1 };

test('the setting is read afresh when it changes', () => {
  set(KANSAS);
  assert.equal(homeZones().zones.length, 2);
  assert.equal(homeZones().bad, false);
  set(undefined);
  assert.deepEqual(homeZones(), { zones: [], bad: false });
  set('nope');
  assert.equal(homeZones().bad, true);
});

test('a circle outside the home country marks the whole setting bad', () => {
  // Latitude and longitude the wrong way round still fit the ranges, and would guard the wrong place.
  set('-75.0,38.5,30');
  assert.equal(homeZones().bad, true);
  set(`${KANSAS}; 21.0285,105.8542,10`);
  assert.equal(homeZones().bad, true);
  assert.deepEqual(checkPosition(HANOI.lat, HANOI.lng, { source: 'typed' }), { ok: false, why: 'config' });
});

test('a circle on the home country’s edge or in a territory is still a circle at home', () => {
  // The coarse outline draws some border towns in the neighbouring country; a home there must still be a valid setting.
  for (const zone of ['31.7619,-106.485,20', '48.9854,-123.0779,10', '18.4655,-66.1057,15', '21.3069,-157.8583']) {
    set(zone);
    assert.equal(homeZones().bad, false, zone);
    assert.equal(homeZones().zones.length, 1, zone);
  }
});

test('a location near home is refused however it is described', () => {
  set(KANSAS);
  for (const source of ['typed', 'found', 'photo', 'device', undefined]) {
    assert.throws(() => homeSafe({ ...NEAR, source }), HomeRefusal, String(source));
    assert.throws(() => homeSafe(NEAR, { source }), new RegExp(WHY.home.slice(0, 30)), String(source));
  }
});

test('a stop on the way near home is refused too, wherever it is in the list', () => {
  set(KANSAS);
  const [hanoi, near] = [{ ...HANOI, source: 'found' }, { ...NEAR, source: 'found' }];
  for (const stops of [[near], [hanoi, near], [near, hanoi]]) assert.throws(() => stopsSafe(stops, { was: [HANOI] }), HomeRefusal);
  assert.throws(() => stopsSafe([{ ...HANOI, name: '38.6, -98.4' }], { was: [HANOI] }), HomeRefusal);
  const fine = [hanoi, { ...CANYON, source: 'found' }];
  assert.equal(stopsSafe(fine), fine);
  // One the file already holds is not this save's doing.
  assert.doesNotThrow(() => stopsSafe([NEAR], { was: [NEAR] }));
  assert.equal(stopsSafe(null), null);
});

test('a location away from home is returned untouched', () => {
  set(KANSAS);
  const typed = { ...HANOI, source: 'typed' };
  assert.equal(homeSafe(typed), typed);
  assert.equal(homeSafe({ ...CANYON, source: 'found' }).name, 'Grand Canyon');
  assert.equal(homeSafe({ name: 'On the night train' }).name, 'On the night train');
  assert.equal(homeSafe(null), null);
  assert.equal(homeSafe({ name: 'No numbers', lat: '', lng: '' }).name, 'No numbers');
});

test('a position that does not say where it came from is treated as nobody’s choice', () => {
  set(KANSAS);
  // An older page, or anything else that leaves the source off: it must be in the trip's countries.
  assert.throws(() => homeSafe(HANOI, { countries: ['JP'] }), new RegExp(WHY.elsewhere.slice(0, 30)));
  assert.equal(homeSafe(HANOI, { countries: ['VN'] }), HANOI);
  assert.equal(homeSafe({ ...HANOI, source: 'typed' }, { countries: ['JP'] }).name, 'Hanoi');
  // A trip whose countries couldn't be read lets nothing automatic through.
  assert.throws(() => homeSafe(HANOI, { countries: [] }), HomeRefusal);
});

test('with no setting, nothing in the home country is saved — typed, found or otherwise', () => {
  set(undefined);
  for (const source of ['typed', 'found', 'photo', 'device', undefined]) {
    assert.throws(() => homeSafe({ ...CANYON, source }), new RegExp(WHY.unguarded.slice(0, 30)), String(source));
    assert.throws(() => homeSafe({ ...NEAR, source }), HomeRefusal, String(source));
  }
  assert.equal(homeSafe({ ...HANOI, source: 'typed' }).name, 'Hanoi');
});

test('a position the file already holds is not this save’s doing', () => {
  // An old pin must not block every later edit to its entry — not with a zone over it, not with a broken setting.
  for (const zones of [KANSAS, undefined, 'nope']) {
    set(zones);
    assert.equal(homeSafe(NEAR, { was: NEAR }), NEAR, String(zones));
    assert.equal(homeSafe({ name: 'Renamed', lat: 38.60004, lng: -98.40004 }, { was: NEAR }).name, 'Renamed', String(zones)); // same to four places
    assert.equal(homeSafe(CANYON, { was: { lat: '36.1', lng: '-112.1' } }), CANYON, String(zones));
  }
  // Moved, even slightly, it is a new position and is checked as one.
  set(KANSAS);
  assert.throws(() => homeSafe({ ...NEAR, lat: 38.61 }, { was: NEAR }), HomeRefusal);
  assert.throws(() => homeSafe(NEAR, { was: { name: 'No position before' } }), HomeRefusal);
  assert.throws(() => homeSafe(NEAR, { was: null }), HomeRefusal);
});

test('what is thrown never carries a number', () => {
  set(KANSAS);
  for (const loc of [NEAR, { ...HANOI, lat: 'x' }, { name: 'Far', lat: 95, lng: 10 }]) {
    try { homeSafe(loc, { countries: ['JP'] }); assert.fail('expected a refusal'); } catch (e) {
      assert.ok(e instanceof HomeRefusal);
      assert.ok(!/\d/.test(e.message), e.message);
    }
  }
});

test('a place name that is really a position is refused, with or without numbers beside it', () => {
  set(KANSAS);
  const hidden = ['38.6001, -98.4001', 'https://maps.app.goo.gl/AbCdEf123', 'maps.app.goo.gl/AbCdEf123', '38°36′N 98°24′W', 'geo:38.6,-98.4', '86C3JH2X+2C'];
  for (const name of hidden) {
    assert.throws(() => homeSafe({ name }), new RegExp(WHY.name.slice(0, 30)), name);
    assert.throws(() => homeSafe({ ...HANOI, name, source: 'typed' }), HomeRefusal, name);
    assert.throws(() => homeSafe({ name, lat: '', lng: '' }), HomeRefusal, name);
  }
  // With no setting at all it is refused just the same: the name needs no measuring.
  set(undefined);
  assert.throws(() => homeSafe({ name: hidden[0] }), HomeRefusal);
  // A name the file already holds is not this save's doing, however odd.
  set(KANSAS);
  assert.equal(homeSafe({ name: hidden[0] }, { was: { name: hidden[0] } }).name, hidden[0]);
  assert.equal(homeSafe({ ...HANOI, name: ` ${hidden[0]} `, source: 'typed' }, { was: { name: hidden[0] } }).lat, HANOI.lat);
  assert.throws(() => homeSafe({ name: hidden[1] }, { was: { name: hidden[0] } }), HomeRefusal);
  // Ordinary names pass, and a name that isn't text is nobody's business here (it is never written).
  for (const name of ['Hanoi', 'Camp 2', 'Route 66', 'Highway 1, km 30']) assert.equal(homeSafe({ name }).name, name);
  assert.equal(homeSafe({ name: 42 }).name, 42);
});

test('on the laptop the homes come from the private folder, all of them or none', async () => {
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'cw-homes-'));
  const before = process.env.IG_WORK;
  const write = (config: unknown) => writeFileSync(join(dir, 'config.json'), typeof config === 'string' ? config : JSON.stringify(config));
  try {
    set(undefined);
    process.env.IG_WORK = dir;
    // Made-up homes in the middle of Kansas.
    write({ homes: [{ name: 'a', lat: 38.5, lng: -98.5, km: 30 }, { name: 'b', lat: 39.5, lng: -97 }] });
    assert.deepEqual(homeZones(), { zones: [{ lat: 38.5, lng: -98.5, km: 30 }, { lat: 39.5, lng: -97, km: 25 }], bad: false });
    assert.throws(() => homeSafe({ ...NEAR, source: 'typed' }), new RegExp(WHY.home.slice(0, 30)));
    assert.equal(homeSafe({ ...CANYON, source: 'typed' }).name, 'Grand Canyon');
    // One home that can't be read spoils the list: it would go unguarded without a word.
    for (const broken of [
      { homes: [{ name: 'a', lat: 38.5, lng: -98.5, km: 30 }, { name: 'b' }] },
      { homes: [{ name: 'a', lat: 38.5, lng: -98.5 }, null] },
      { homes: [{ lat: 38.5 }] },
      { homes: 'here' },
      '{ not json',
      '\uFEFF{"homes":[]}',
    ]) {
      write(broken);
      assert.equal(homeZones().bad, true, JSON.stringify(broken));
      assert.throws(() => homeSafe({ ...HANOI, source: 'typed' }), new RegExp(WHY.config.slice(0, 30)));
    }
    // No homes listed is the same as no setting: nothing in the home country, the rest as usual.
    for (const none of [{ homes: [] }, {}]) {
      write(none);
      assert.deepEqual(homeZones(), { zones: [], bad: false });
      assert.throws(() => homeSafe({ ...CANYON, source: 'typed' }), new RegExp(WHY.unguarded.slice(0, 30)));
    }
    // The setting itself, when there is one, is the only word on it.
    write({ homes: [{ name: 'b' }] });
    set(KANSAS);
    assert.equal(homeZones().bad, false);
  } finally {
    if (before == null) delete process.env.IG_WORK; else process.env.IG_WORK = before;
    rmSync(dir, { recursive: true, force: true });
  }
});
