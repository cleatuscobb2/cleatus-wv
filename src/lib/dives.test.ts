import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { DIVES } from '../data/dives.ts';
import { FLAGS } from '../data/been-to.ts';
import { COUNTRY_NAMES } from '../data/trip-meta.ts';
import { chartFloor, deepest, diveMetrics, metres, whenText, type LoggedDive } from './dives.ts';

const log: LoggedDive[] = JSON.parse(readFileSync('src/content/places/visited.json', 'utf8'));
const entry = (id: string) => readFileSync(`src/content/entries/${id}.mdx`, 'utf8');
/** Line breaks and curly quotes are the only things allowed to differ. */
const flat = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ');

test('every entry named exists, and every quote is in it word for word', () => {
  for (const p of DIVES) {
    for (const e of p.entries) assert.ok(existsSync(`src/content/entries/${e}.mdx`), `${p.id}: no entry ${e}`);
    if (!p.quote) continue;
    assert.ok(p.entries.includes(p.quote.entry), `${p.id}: the quote's entry isn't in its list`);
    assert.ok(flat(entry(p.quote.entry)).includes(flat(p.quote.text)), `${p.id}: "${p.quote.text}" isn't in ${p.quote.entry}`);
  }
});

test('every recorded depth is a number written in one of its entries, or says who told it', () => {
  for (const p of DIVES) {
    for (const s of p.sites.filter((x) => x.ft != null && !x.told)) {
      assert.ok(p.entries.some((e) => new RegExp(`\\b${s.ft}(?!\\d)`).test(entry(e).replace(/^---[\s\S]*?\n---/, ''))), `${p.id}: ${s.ft} ft isn't in an entry`);
    }
  }
});

test('the photos are all on the site', () => {
  for (const ph of DIVES.flatMap((p) => p.photos)) {
    assert.ok(existsSync(`assets${ph.src}`), ph.src);
    assert.ok(ph.alt && ph.caption, ph.src);
  }
});

test('the countries are the ones the scuba stamp counts, and the United States, which the travel log never does', () => {
  const m = diveMetrics(log);
  const ours = new Set([...m.places, ...m.logged].map((p) => p.country));
  assert.deepEqual([...ours].sort(), [...FLAGS.scuba, 'US'].sort());
  assert.equal(m.countries, FLAGS.scuba.length + 1);
  for (const c of ours) assert.ok(COUNTRY_NAMES[c], c);
});

test('each id in the log is real, and used once', () => {
  const ids = DIVES.flatMap((p) => p.log);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) assert.ok(log.some((l) => l.id === id && l.dived), id);
  assert.equal(new Set(DIVES.map((p) => p.id)).size, DIVES.length);
});

test('a place newly ticked "dived" turns up by itself', () => {
  const before = diveMetrics(log);
  const after = diveMetrics([...log, { id: 'phu-quoc-vn', name: 'Phu Quoc', country: 'VN', when: '2027-01', dived: true }]);
  assert.equal(after.placeCount, before.placeCount + 1);
  assert.equal(after.countries, before.countries + 1);
  assert.equal(after.logged[0].name, 'Phu Quoc');
  const not = diveMetrics([...log, { id: 'x', name: 'X', country: 'VN' }]);
  assert.equal(not.placeCount, before.placeCount);
});

test('depths run deepest first, and the places follow them', () => {
  const m = diveMetrics(log);
  assert.deepEqual(m.depths.map((d) => d.ft), [...m.depths.map((d) => d.ft)].sort((a, b) => b - a));
  assert.equal(m.places[0].id, m.depths[0].place.id);
  assert.deepEqual([m.depths[0].site, m.depths[0].ft, m.depths[0].m, m.depths[0].year], ['Great Blue Hole', 152, 46, '2008']);
  const first = m.places.findIndex((p) => !deepest(p));
  assert.ok(m.places.slice(first).every((p) => !deepest(p)), 'a logged depth comes after one that has none');
});

test('metres and the chart floor', () => {
  assert.equal(metres(135), 41);
  assert.equal(metres(82), 25);
  assert.equal(chartFloor([{ ft: 135 }]), 150);
  assert.equal(chartFloor([{ ft: 145 }]), 180);
  assert.equal(chartFloor([]), 120);
});

test('whenText reads as a person would say it', () => {
  assert.equal(whenText(['2008', '2012-07-06']), '2008 and July 2012');
  assert.equal(whenText(['2016-01-19', '2016-01-20', '2016-01-21']), 'January 2016');
  assert.equal(whenText(['2011-05-30', '2011-06-05']), 'May to June 2011');
  assert.equal(whenText(['2008-01', '2011-04-02', '2011-04-03']), 'January 2008 and April 2011');
  assert.equal(whenText(['2006-08']), 'August 2006');
  assert.equal(whenText([]), '');
});
