import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  axisTicks, changeLine, counted, dayPair, emptyText, knownCountries, labelledDays, longDay, niceTop, periodFrom, rangeLabel, RANGES, rankedRows, shortDay,
} from './readers-math.ts';

test('the period comes from the query, and anything else is 30 days', () => {
  for (const n of RANGES) assert.equal(periodFrom(String(n)), n);
  for (const bad of [null, '', '0', '2', '-7', 'abc', '1e9']) assert.equal(periodFrom(bad), 30);
  assert.deepEqual(RANGES.map(rangeLabel), ['1 day', '7 days', '30 days', '90 days', '1 year']);
});

test('the change line says which way, by how much, and against what', () => {
  assert.deepEqual(changeLine(120, 100, 30), { text: '▲ 20% vs the 30 days before', dir: 'up' });
  assert.deepEqual(changeLine(50, 100, 7), { text: '▼ 50% vs the 7 days before', dir: 'down' });
  assert.deepEqual(changeLine(0, 4, 1), { text: '▼ 100% vs the day before', dir: 'down' });
  assert.deepEqual(changeLine(1001, 1000, 90), { text: '= 0% vs the 90 days before' });
});

test('with nothing before, the change line is "new", or absent when there is nothing now either', () => {
  assert.deepEqual(changeLine(3, 0, 30), { text: 'new this period' });
  assert.deepEqual(changeLine(3, 0, 1), { text: 'new on this day' });
  assert.equal(changeLine(0, 0, 30), null);
});

test('the axis tops out at 1, 2 or 5 times a power of ten', () => {
  const cases: [number[], number][] = [
    [[], 1], [[0, 0], 1], [[1], 1], [[2], 2], [[3], 5], [[6], 10], [[10], 10], [[11], 20], [[499], 500], [[1000], 1000], [[1001], 2000],
  ];
  for (const [values, top] of cases) assert.equal(niceTop(values), top, String(values));
});

test('the middle tick is drawn only when it is a whole number', () => {
  assert.deepEqual(axisTicks(1), [0, 1]);
  assert.deepEqual(axisTicks(2), [0, 1, 2]);
  assert.deepEqual(axisTicks(5), [0, 5]);
  assert.deepEqual(axisTicks(100), [0, 50, 100]);
});

test('day labels are evenly apart, end on the last day, and never crowd it', () => {
  assert.deepEqual(labelledDays(0), []);
  assert.deepEqual(labelledDays(1), [0]);
  assert.deepEqual(labelledDays(7), [0, 2, 4, 6]);
  assert.deepEqual(labelledDays(30), [0, 5, 10, 15, 20, 29]);
  for (const n of [2, 7, 30, 90, 365]) {
    const at = labelledDays(n);
    const every = Math.ceil(n / 6);
    assert.equal(at.at(-1), n - 1);
    for (let i = 1; i < at.length; i++) assert.ok(at[i] - at[i - 1] >= every, `${n}: ${at}`);
  }
});

test('ranked rows are largest first, cut to the limit, with the largest as the full bar', () => {
  const m = new Map([['a', 1], ['b', 4], ['c', 2], ['d', 2]]);
  assert.deepEqual(rankedRows(m, 3), { rows: [{ key: 'b', value: 4 }, { key: 'c', value: 2 }, { key: 'd', value: 2 }], max: 4 });
  assert.deepEqual(rankedRows(new Map(), 5), { rows: [], max: 1 });
});

test('one day is set beside the day before, on one scale', () => {
  assert.deepEqual(dayPair('2026-12-25', 3, 12), { rows: [{ key: '25 Dec, so far', value: 3 }, { key: '24 Dec', value: 12 }], max: 12 });
  assert.equal(dayPair('2027-01-01', 1, 0).rows[1].key, '31 Dec');
  assert.equal(dayPair('2026-12-25', 0, 0).max, 1);
});

test('the empty page says what kind of nothing it is', () => {
  assert.match(emptyText(null, 9), /^Nothing counted in this period yet\./);
  assert.match(emptyText('2026-12-25', 0), /^Nothing counted yet on 25 Dec\. .*just begun\.$/);
  assert.match(emptyText('2026-12-25', 1), / The day before had 1 page view\.$/);
  assert.match(emptyText('2026-12-25', 1234), / The day before had 1,234 page views\.$/);
});

test('words for days and counts', () => {
  assert.equal(shortDay('2026-12-05'), '5 Dec');
  assert.match(longDay('2026-12-25'), /^Fri,? 25 Dec 2026$/);
  assert.equal(counted(0, 'view'), '0 views');
  assert.equal(counted(1, 'visitor'), '1 visitor');
  assert.equal(knownCountries(['US', 'XX', 'VN']), 2);
  assert.equal(knownCountries([]), 0);
});
