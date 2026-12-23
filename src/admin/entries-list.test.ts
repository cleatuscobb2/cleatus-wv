import { test } from 'node:test';
import assert from 'node:assert/strict';
import { byline, fmtDay, groupEntries, haystack, matches, type EntryRow } from './entries-list.ts';

const row = (over: Partial<EntryRow>): EntryRow => ({
  trip: 'japan-2022', slug: 'a', title: 'A', date: '2022-12-28', day: null,
  authors: ['beth'], draft: false, excerpt: '', ...over,
});
const trip = (id: string, start: string) => ({ id, title: id, short: id, start, end: start });

test('trips come newest first, and so do the entries inside each', () => {
  const groups = groupEntries(
    [
      row({ trip: 'japan-2022', slug: 'first', date: '2022-12-26' }),
      row({ trip: 'vietnam', slug: 'only', date: '2026-12-23' }),
      row({ trip: 'japan-2022', slug: 'last', date: '2022-12-31' }),
    ],
    [trip('japan-2022', '2022-12-26'), trip('vietnam', '2026-12-23')],
  );
  assert.deepEqual(groups.map((g) => g.trip.id), ['vietnam', 'japan-2022']);
  assert.deepEqual(groups[1].entries.map((e) => e.slug), ['last', 'first']);
});

test('on one date, the later trek day comes first', () => {
  const [g] = groupEntries(
    [row({ slug: 'day-3', day: 3 }), row({ slug: 'day-9', day: 9 }), row({ slug: 'no-day' })],
    [trip('japan-2022', '2022-12-26')],
  );
  assert.deepEqual(g.entries.map((e) => e.slug), ['day-9', 'day-3', 'no-day']);
});

test('a draft is listed like any other entry', () => {
  const [g] = groupEntries([row({ slug: 'plan', draft: true })], [trip('japan-2022', '2022-12-26')]);
  assert.equal(g.entries[0].draft, true);
});

test('an entry whose trip has no trip file still appears, in a group of its own at the end', () => {
  const groups = groupEntries(
    [row({ trip: 'orphaned', slug: 'x' }), row({ trip: 'japan-2022', slug: 'y' })],
    [trip('japan-2022', '2022-12-26')],
  );
  assert.deepEqual(groups.map((g) => [g.trip.id, g.trip.known, g.entries.length]), [
    ['japan-2022', true, 1],
    ['orphaned', false, 1],
  ]);
});

test('a trip with no entries yet is left out', () => {
  const groups = groupEntries([row({})], [trip('japan-2022', '2022-12-26'), trip('empty', '2030-01-01')]);
  assert.deepEqual(groups.map((g) => g.trip.id), ['japan-2022']);
});

test('every entry handed in comes back exactly once', () => {
  const rows = Array.from({ length: 40 }, (_, i) => row({ trip: `t${i % 5}`, slug: `e${i}`, date: `2020-01-${String((i % 28) + 1).padStart(2, '0')}` }));
  const groups = groupEntries(rows, [trip('t0', '2020-01-01'), trip('t1', '2019-01-01'), trip('t2', '2021-01-01')]);
  const back = groups.flatMap((g) => g.entries.map((e) => e.slug)).sort();
  assert.deepEqual(back, rows.map((r) => r.slug).sort());
});

test('search finds words in the title or the opening, in any order and any case', () => {
  const hay = haystack({ title: 'New Year\'s Eve in Osaka 12/31/22', excerpt: 'We saw in 2023 in Osaka.' });
  assert.equal(matches(hay, 'osaka'), true);
  assert.equal(matches(hay, 'EVE new'), true);
  assert.equal(matches(hay, '  saw   2023 '), true);
  assert.equal(matches(hay, 'osaka kyoto'), false);
});

test('a phone’s curly quotes find a title typed with straight ones, and the reverse', () => {
  const straight = haystack({ title: "Vaca vibes haven't taken effect yet", excerpt: 'She said "go".' });
  assert.equal(matches(straight, 'haven\u2019t'), true);
  assert.equal(matches(straight, '\u201Cgo\u201D'), true);
  const curly = haystack({ title: 'Beth\u2019s birthday', excerpt: '' });
  assert.equal(matches(curly, "beth's"), true);
  assert.equal(matches(curly, 'Beth\u2019s'), true);
});

test('an empty search matches everything', () => {
  assert.equal(matches('anything', ''), true);
  assert.equal(matches('anything', '   '), true);
});

test('bylines and dates read as plain words', () => {
  assert.equal(byline(['beth']), 'Beth');
  assert.equal(byline(['andy', 'beth']), 'Andy & Beth');
  assert.equal(fmtDay('2026-12-23'), '23 Dec 2026');
  assert.equal(fmtDay('2022-01-01'), '1 Jan 2022');
  assert.equal(fmtDay('not a date'), 'not a date');
});
