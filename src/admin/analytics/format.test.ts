import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fmt, compact, dur, pct, change, changeText, dayLabel, rangeLabel, countryName, langName, sourceName, clip, withUnit } from './format.ts';

test('fmt, compact, dur, pct', () => {
  assert.equal(fmt(1284), '1,284');
  assert.equal(compact(9999), '9,999');
  assert.equal(compact(12940), '12.9K');
  assert.equal(compact(1250000), '1.3M');
  assert.equal(dur(0), '–');
  assert.equal(dur(45), '45s');
  assert.equal(dur(125), '2m 5s');
  assert.equal(dur(120), '2m');
  assert.equal(pct(1, 0), 0);
  assert.equal(pct(1, 3), 33);
});

test('change', () => {
  assert.deepEqual(change(110, 100), { dir: 'up', pct: 10 });
  assert.deepEqual(change(90, 100), { dir: 'down', pct: 10 });
  assert.deepEqual(change(100, 100), { dir: 'same', pct: 0 });
  assert.deepEqual(change(1001, 1000), { dir: 'same', pct: 0 });
  assert.deepEqual(change(5, 0), { dir: 'new' });
  assert.deepEqual(change(0, 0), { dir: 'none' });
  assert.deepEqual(change(0, 50), { dir: 'down', pct: 100 });
});

test('changeText', () => {
  assert.equal(changeText({ dir: 'up', pct: 12 }, 30), '▲ 12% vs the 30 days before');
  assert.equal(changeText({ dir: 'down', pct: 5 }, 365), '▼ 5% vs the year before');
  assert.equal(changeText({ dir: 'same', pct: 0 }, 30), '= 0% vs the 30 days before');
  assert.equal(changeText({ dir: 'new' }, 30), 'New this period');
  assert.equal(changeText({ dir: 'none' }, 30), '');
});

test('days and names', () => {
  assert.equal(dayLabel('2026-12-03'), '3 Dec');
  assert.equal(rangeLabel('2026-12-03', '2026-12-10'), '3–10 Dec');
  assert.equal(rangeLabel('2026-11-28', '2026-12-04'), '28 Nov – 4 Dec');
  assert.equal(countryName('DE'), 'Germany');
  assert.equal(countryName('XX'), 'Unknown');
  assert.equal(countryName('ZZ'), 'ZZ');
  assert.equal(langName('de'), 'German');
  assert.equal(sourceName('(direct)'), 'Direct or unknown');
  assert.equal(sourceName('t.co'), 't.co');
});

test('clip', () => {
  assert.equal(clip('Day 9 Gondogoro La', 12), 'Day 9…');
  assert.equal(clip('Abcdefghijklmnop', 8), 'Abcdefg…');
  assert.equal(clip('Short', 12), 'Short');
});

test('rangeLabel names the years when a range crosses one', () => {
  assert.equal(rangeLabel('2025-12-23', '2026-12-22'), '23 Dec 2025 – 22 Dec 2026');
  assert.equal(rangeLabel('2025-12-22', '2026-12-22'), '22 Dec 2025 – 22 Dec 2026');
  assert.equal(rangeLabel('2025-12-28', '2026-01-03'), '28 Dec 2025 – 3 Jan 2026');
  assert.equal(rangeLabel('2026-12-03', '2026-12-10'), '3–10 Dec');
});

test('compact drops a trailing .0 and rolls 999.95K over to 1M', () => {
  assert.equal(compact(12000), '12K');
  assert.equal(compact(999950), '1M');
  assert.equal(compact(999960), '1M');
  assert.equal(compact(1000000), '1M');
  assert.equal(compact(1250000), '1.3M');
  assert.equal(compact(12940), '12.9K');
});

test('fmt and compact never put NaN or Infinity on screen', () => {
  for (const n of [NaN, Infinity, -Infinity]) {
    assert.equal(fmt(n), '–');
    assert.equal(compact(n), '–');
  }
  assert.equal(fmt(0), '0');
  assert.equal(compact(0), '0');
});

test('dur shows hours for long durations', () => {
  assert.equal(dur(3599), '59m 59s');
  assert.equal(dur(3600), '1h');
  assert.equal(dur(48848), '13h 34m');
  assert.equal(dur(3660), '1h 1m');
  assert.equal(dur(3629), '1h'); // seconds drop once there are hours
});

test('withUnit attaches % and spaces word units', () => {
  assert.equal(withUnit('41', '%'), '41%');
  assert.equal(withUnit('12', 'sec'), '12 sec');
  assert.equal(withUnit('12', ' sec'), '12 sec');
  assert.equal(withUnit('12', ''), '12');
});
