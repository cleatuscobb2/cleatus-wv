import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_SEARCH, addressOf, searchFrom, select, type EntryGroup, type EntryItem } from './entries-view.ts';

const entry = (slug: string, over: Partial<EntryItem> = {}): EntryItem => ({
  slug, title: slug, date: '1 Jan 2026', day: null, by: 'Andy', place: null, pinned: true, draft: false, hay: slug, ...over,
});
const group = (id: string, entries: EntryItem[]): EntryGroup => ({ id, title: id, short: id, dates: null, known: true, entries });
const GROUPS = [
  group('hanoi', [entry('lake', { draft: true, pinned: false }), entry('train street')]),
  group('k2', [entry('lake camp')]),
];

test('with no search everything is shown and counted plainly', () => {
  const r = select(GROUPS, NO_SEARCH);
  assert.equal(r.tally, '3 entries');
  assert.deepEqual(r.groups.map((g) => g.tally), ['2 entries', '1 entry']);
});

test('a search leaves out trips with no match and says how many of how many', () => {
  const r = select(GROUPS, { ...NO_SEARCH, text: ' lake ' });
  assert.equal(r.tally, '2 of 3 entries');
  assert.deepEqual(r.groups.map((g) => [g.id, g.tally]), [['hanoi', '1 of 2'], ['k2', '1 entry']]);
  assert.deepEqual(select(GROUPS, { ...NO_SEARCH, text: 'street' }).groups.map((g) => g.id), ['hanoi']);
});

test('trip, drafts and not-on-the-map narrow together', () => {
  assert.equal(select(GROUPS, { ...NO_SEARCH, trip: 'k2' }).visible, 1);
  assert.equal(select(GROUPS, { ...NO_SEARCH, drafts: true }).visible, 1);
  assert.equal(select(GROUPS, { ...NO_SEARCH, nopin: true }).visible, 1);
  const none = select(GROUPS, { ...NO_SEARCH, trip: 'k2', drafts: true });
  assert.equal(none.visible, 0);
  assert.equal(none.tally, '0 of 3 entries');
});

test('only spaces is not a search', () => {
  assert.equal(select(GROUPS, { ...NO_SEARCH, text: '  ' }).tally, '3 entries');
  assert.equal(addressOf('/admin/entries', { ...NO_SEARCH, text: '  ' }, '#trip-k2'), '/admin/entries#trip-k2');
});

test('a search survives the round trip through the address, and drops the anchor', () => {
  const s = { text: 'lake & train', trip: 'hanoi', drafts: true, nopin: true };
  const url = addressOf('/admin/entries', s, '#trip-k2');
  assert.equal(url, '/admin/entries?q=lake+%26+train&trip=hanoi&drafts=1&nopin=1');
  assert.deepEqual(searchFrom(url.slice(url.indexOf('?')), NO_SEARCH, GROUPS), s);
});

test('an unknown trip or a tick box that is not shown is ignored', () => {
  const s = searchFrom('?trip=atlantis&drafts=1&nopin=1', NO_SEARCH, [GROUPS[1]]);
  assert.deepEqual(s, NO_SEARCH);
});

test('what was typed before the script arrived is kept unless the address says otherwise', () => {
  const typed = { text: 'camp', trip: 'k2', drafts: true, nopin: false };
  assert.deepEqual(searchFrom('', typed, GROUPS), typed);
  assert.equal(searchFrom('?q=lake', typed, GROUPS).text, 'lake');
});
