import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foundFor, inOrder, nearby, next, parseLine, pending, search, searchLine, searchable, startWork, work } from './places-list.ts';
import type { Hand, Hit } from './places-list.ts';

const names = { VN: 'Vietnam', LA: 'Laos', JP: 'Japan' };
const hanoi: Hit = { name: 'Hanoi', display_name: 'Hanoi, Vietnam', lat: '21.0285', lon: '105.8542', address: { country_code: 'vn' } };
const hue: Hit = { display_name: 'Hue, Vietnam', lat: '16.4637', lon: '107.5909', address: { country_code: 'vn' } };
const stored: Hand[] = [
  { id: 'vang-vieng', name: 'Vang Vieng', country: 'LA', lat: 18.92, lng: 102.45, when: '2007' },
  { id: 'nara', name: 'Nara', country: 'JP', lat: 34.68, lng: 135.8 },
];
const reply = (body: unknown) => async () => new Response(JSON.stringify(body));

test('a line gives its name, year, note and dive mark', () => {
  assert.deepEqual(parseLine('Luang Prabang 2007 — the night market'), { q: 'Luang Prabang', when: '2007', note: 'the night market', dived: undefined });
  assert.deepEqual(parseLine('Kyoto, Japan 2023-01'), { q: 'Kyoto, Japan', when: '2023-01', note: undefined, dived: undefined });
  assert.deepEqual(parseLine('Cozumel, Mexico (dive)'), { q: 'Cozumel, Mexico', when: undefined, note: undefined, dived: true });
});

test('a position never reaches the place search', async () => {
  let asked = 0;
  const get = async () => { asked++; return new Response('[]'); };
  for (const q of ['21.0285, 105.8542', 'Hotel 21.0285, 105.8542', 'https://maps.app.goo.gl/x', '21°1\'42"N 105°51\'15"E']) {
    assert.deepEqual(await search(q, names, get), []);
  }
  assert.equal(asked, 0);
});

test('a position split by a dash, a year or a dive mark never reaches the place search either', async () => {
  let asked = 0;
  const get = async () => { asked++; return new Response('[]'); };
  for (const line of ['21.0285 - 105.8542', '21.0285 — 105.8542 2019', '21.0285 -- 105.8542 (dive)', 'Hotel 21.0285 – 105.8542']) {
    assert.deepEqual(await searchLine(line, names, get), [], line);
  }
  assert.equal(asked, 0);
  await searchLine('Luang Prabang 2007 — the night market', names, async (url) => { asked++; assert.match(url, /q=Luang%20Prabang$/); return new Response('[]'); });
  assert.equal(asked, 1);
});

test('a position pasted over two lines is searched for by neither line', async () => {
  assert.deepEqual(searchable(['Hanoi, Vietnam 2019', '21.0285', '105.8542', 'Hue']), [true, false, false, true]);
  assert.deepEqual(searchable(['Lat: 21.0285', 'Lng: 105.8542']), [false, false]);
  assert.deepEqual(searchable(['21.0285,', '105.8542', 'Luang Prabang 2007']), [false, false, true]);
  // Years and ordinary names side by side are still names.
  assert.deepEqual(searchable(['Hanoi 2019', 'Hue 2019', 'Lisbon 2019-04', 'Route 66']), [true, true, true, true]);
  assert.deepEqual(searchable([]), []);
  // A line with no letter in its name is not a name, whatever sits beside it.
  let asked = 0;
  const get = async () => { asked++; return new Response('[]'); };
  for (const line of ['21.0285', '105', '2019', '(dive)', '12 - 2019']) assert.deepEqual(await searchLine(line, names, get), [], line);
  assert.equal(asked, 0);
});

test('the search keeps known countries and treats a failure as nothing found', async () => {
  const odd = { ...hanoi, address: { country_code: 'zz' } };
  assert.deepEqual(await search('Hanoi', names, reply([odd, hanoi, { ...hanoi, address: undefined }])), [hanoi]);
  assert.deepEqual(await search('Hanoi', names, reply({ error: 'busy' })), []);
  assert.deepEqual(await search('Hanoi', names, async () => { throw new TypeError('offline'); }), []);
});

test('nearby names an entry first, then the list, within 25 km', () => {
  const mine: Hand[] = [{ name: 'My Hanoi', country: 'VN', lat: 21.03, lng: 105.85 }];
  assert.equal(nearby(21.0285, 105.8542, [{ name: 'Hanoi', lat: 21.1, lng: 105.8, n: 1 }], mine), 'Hanoi is already on the map (1 entry)');
  assert.equal(nearby(21.0285, 105.8542, [{ name: 'Hanoi', lat: 21.1, lng: 105.8, n: 3 }], mine), 'Hanoi is already on the map (3 entries)');
  assert.equal(nearby(21.0285, 105.8542, [], mine), 'My Hanoi is already in your list');
  assert.equal(nearby(16.46, 107.59, [], mine), '');
});

test('found places are ticked unless already on the map, and only ticked ones are sent', () => {
  let w = startWork(stored);
  assert.deepEqual(pending(w, stored), { text: 'No changes.', bad: false, canSave: false, dirty: false });
  w = work(w, { do: 'found', fresh: [foundFor('Hanoi 2019 - pho', [hanoi, hue]), foundFor('Nowhere', [])], fromEntries: [] });
  assert.equal(pending(w, stored).text, 'Will add 1.');
  assert.deepEqual(next(w), [...stored, { name: 'Hanoi', country: 'VN', lat: 21.0285, lng: 105.8542, when: '2019', note: 'pho' }]);
  w = work(w, { do: 'pick', key: w.rows[0].key, pick: 1 });
  assert.equal(w.rows[0].it.name, 'Hue');
  w = work(w, { do: 'row', key: w.rows[0].key, set: { name: '  ' } });
  assert.equal(next(w)[2].name, 'Hue');
  w = work(w, { do: 'row', key: w.rows[0].key, set: { keep: false } });
  assert.equal(next(w).length, 2);

  const near = work(startWork([]), { do: 'found', fresh: [foundFor('Hanoi', [hanoi])], fromEntries: [{ name: 'Hanoi', lat: 21, lng: 105.8, n: 2 }] });
  assert.equal(near.rows[0].it.keep, false);
});

test('pending counts removals and changes, and a bad year stops the save', () => {
  let w = startWork(stored);
  w = work(w, { do: 'hand', key: 0, set: { note: 'tubing' } });
  w = work(w, { do: 'dropHand', key: 1 });
  assert.deepEqual(pending(w, stored), { text: 'Will remove 1, change 1.', bad: false, canSave: true, dirty: true });
  w = work(w, { do: 'hand', key: 0, set: { when: '2007-13' } });
  // Not saveable as it stands, and still something to lose by leaving.
  assert.deepEqual(pending(w, stored), { text: 'Fix the year on Vang Vieng — YYYY or YYYY-MM.', bad: true, canSave: false, dirty: true });
  w = work(w, { do: 'hand', key: 0, set: { when: '2007', note: undefined } });
  assert.equal(pending(w, stored).text, 'Will remove 1.');
});

test('a change undone sends the file’s own values again', () => {
  let w = startWork(stored);
  w = work(w, { do: 'hand', key: 1, set: { dived: true } });
  w = work(w, { do: 'hand', key: 1, set: { dived: undefined } });
  assert.equal(JSON.stringify(next(w)), JSON.stringify(stored));
  assert.equal(pending(w, stored).canSave, false);
});

test('the list reads by country, then name', () => {
  assert.deepEqual(inOrder(startWork(stored).hand, names).map((k) => k.it.name), ['Nara', 'Vang Vieng']);
});
