import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  NO_FILTERS, authorsOf, conflictText, defaultMessage, describe, isDirty, keyOf, matches, readSaving, readView, startOf, withTag,
  type CurateEntry, type RowState,
} from './curate-rows.ts';

const TAGS = ['trekking', 'food', 'city'];
const entry = (over: Partial<CurateEntry> = {}): CurateEntry => ({
  path: 'src/content/entries/hanoi/day-one.mdx', version: 'v1', trip: 'hanoi', tripShort: 'Hanoi', slug: 'day-one',
  title: 'Day One', date: '2024-02-02', day: 1, authors: ['beth'], tags: ['food'], bethCried: false, draft: false,
  excerpt: 'We landed late and found noodles', ...over,
});
const edit = (r: RowState, cur: Partial<RowState['cur']>): RowState => ({ orig: r.orig, cur: { ...r.cur, ...cur } });

test('bylines go to one key and back', () => {
  assert.equal(keyOf(['andy', 'beth']), 'both');
  assert.equal(keyOf(['andy']), 'andy');
  assert.equal(keyOf(['beth']), 'beth');
  assert.equal(keyOf([]), 'beth');
  assert.deepEqual(authorsOf('both'), ['andy', 'beth']);
  assert.deepEqual(authorsOf('andy'), ['andy']);
});

test('ticking and unticking the same tag leaves nothing to save, whatever the order', () => {
  const start = startOf(entry({ tags: ['food', 'city'] }));
  assert.equal(isDirty(start), false);
  const off = { orig: start.orig, cur: withTag(start.cur, 'food', false) };
  assert.equal(isDirty(off), true);
  const back = { orig: off.orig, cur: withTag(off.cur, 'food', true) };
  assert.deepEqual(back.cur.tags, ['city', 'food']);
  assert.equal(isDirty(back), false);
  assert.deepEqual(start.orig.tags, ['food', 'city'], 'the saved setting is never edited in place');
});

test('filters', () => {
  const e = entry();
  const r = startOf(e);
  assert.ok(matches(NO_FILTERS, e, r));
  assert.ok(matches({ ...NO_FILTERS, trip: 'hanoi', by: 'beth' }, e, r));
  assert.ok(!matches({ ...NO_FILTERS, trip: 'k2' }, e, r));
  assert.ok(!matches({ ...NO_FILTERS, untagged: true }, e, r));
  assert.ok(!matches({ ...NO_FILTERS, changed: true }, e, r));
  assert.ok(matches({ ...NO_FILTERS, q: '  NOODLES ' }, e, r));
  assert.ok(!matches({ ...NO_FILTERS, q: 'glacier' }, e, r));
  const moved = edit(r, { by: 'andy', tags: [] });
  assert.ok(matches({ ...NO_FILTERS, by: 'andy', untagged: true, changed: true }, e, moved), 'filters read what is on screen, not what is saved');
});

test('the commit message names every change', () => {
  const a = entry();
  const b = entry({ slug: 'day-two', bethCried: true });
  const ra = edit(startOf(a), { tags: ['city', 'trekking'], by: 'both' });
  const rb = edit(startOf(b), { cried: false });
  assert.deepEqual(describe(TAGS, ra), ['+trekking', '−food', '+city', 'by Beth → Both']);
  assert.equal(
    defaultMessage(TAGS, [{ e: a, r: ra }, { e: b, r: rb }]),
    'Curate 2 entries: tags, bylines, Beth cried\n\n- hanoi/day-one: +trekking  −food  +city  by Beth → Both\n- hanoi/day-two: Beth cried removed',
  );
  assert.match(defaultMessage(TAGS, [{ e: b, r: rb }]), /^Curate 1 entry: Beth cried\n/);
});

test('a conflict names the entries by title, or by path when the title is unknown', () => {
  const e = entry();
  assert.match(conflictText([e.path, 'x.mdx'], [e]), /someone else changed: “Day One”, “x\.mdx”\. Note/);
  assert.match(conflictText(undefined, [e]), /changed: one of these entries\. Note/);
});

test('the view kept across a reload', () => {
  assert.equal(readView(null, []), null);
  assert.equal(readView('{oops', []), null);
  const raw = JSON.stringify({ trip: 'hanoi', by: 'andy', untagged: true, q: 'x', scroll: 40 });
  assert.deepEqual(readView(raw, ['hanoi']), { trip: 'hanoi', by: 'andy', untagged: true, q: 'x', scroll: 40 });
  assert.equal(readView(raw, ['k2'])?.trip, '', 'a trip that has gone falls back to all trips');
});

test('the just-saved flag lasts 15 seconds', () => {
  assert.equal(readSaving(null, 1000), null);
  assert.deepEqual(readSaving('1000', 2000), { commit: null });
  assert.deepEqual(readSaving('1000 abc123', 16_000), { commit: 'abc123' });
  assert.equal(readSaving('1000 abc123', 16_001), null);
  assert.equal(readSaving('junk', 2000), null);
});
