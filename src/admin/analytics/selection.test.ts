import { test } from 'node:test';
import assert from 'node:assert/strict';
import { INITIAL, reduce, validSelection, decodeHash, encodeHash, type View } from './selection.ts';

const V = (o: Partial<View> = {}): View => ({ ...INITIAL, ...o });

test('reduce days sets the period, clears zoom and keeps sel', () => {
  const v = reduce(V({ sel: { kind: 'country', key: 'DE' }, zoom: ['2026-12-01', '2026-12-05'] }), { type: 'days', days: 90 });
  assert.deepEqual(v, { days: 90, sel: { kind: 'country', key: 'DE' }, zoom: null });
});
test('reduce select toggles and replaces', () => {
  const de = { kind: 'country', key: 'DE' } as const;
  const fr = { kind: 'country', key: 'FR' } as const;
  assert.equal(reduce(V({ sel: de }), { type: 'select', sel: de }).sel, null);
  const z: [string, string] = ['2026-12-01', '2026-12-05'];
  const r = reduce(V({ sel: de, zoom: z }), { type: 'select', sel: fr });
  assert.deepEqual(r.sel, fr);
  assert.deepEqual(r.zoom, z);
  assert.deepEqual(reduce(V(), { type: 'select', sel: de }).sel, de);
});
test('reduce clear, zoom, replace', () => {
  assert.equal(reduce(V({ sel: { kind: 'source', key: 't.co' } }), { type: 'clear' }).sel, null);
  assert.deepEqual(reduce(V(), { type: 'zoom', range: ['2026-12-10', '2026-12-03'] }).zoom, ['2026-12-03', '2026-12-10']);
  assert.equal(reduce(V(), { type: 'zoom', range: ['2026-12-10', '2026-12-10'] }).zoom, null);
  assert.equal(reduce(V({ zoom: ['2026-12-01', '2026-12-05'] }), { type: 'zoom', range: null }).zoom, null);
  const view = V({ days: 7 });
  assert.equal(reduce(V(), { type: 'replace', view }), view);
});

test('validSelection', () => {
  assert.deepEqual(validSelection('country', 'DE'), { kind: 'country', key: 'DE' });
  assert.deepEqual(validSelection('country', 'XX'), { kind: 'country', key: 'XX' });
  assert.equal(validSelection('country', 'de'), null);
  assert.equal(validSelection('country', 'DEU'), null);
  assert.ok(validSelection('source', '(direct)'));
  assert.ok(validSelection('source', 't.co'));
  assert.equal(validSelection('source', 'a'.repeat(81)), null);
  assert.equal(validSelection('source', 'a b'), null);
  assert.ok(validSelection('page', '/k2/day-9/'));
  for (const bad of ['/k2/day-9', '/admin/x/', '/api/x/', '//x']) assert.equal(validSelection('page', bad), null, bad);
  assert.equal(validSelection('city', 'Hanoi'), null);
});

test('encodeHash', () => {
  assert.equal(encodeHash(V({ days: 90, sel: { kind: 'page', key: '/k2/day-9/' } })), 'days=90&page=%2Fk2%2Fday-9%2F');
  assert.equal(encodeHash(V({ days: 30, sel: null })), 'days=30');
  assert.equal(encodeHash(V({ zoom: ['2026-12-01', '2026-12-05'] })), 'days=30');
});

test('decodeHash', () => {
  assert.deepEqual(decodeHash('#days=7&country=DE'), { days: 7, sel: { kind: 'country', key: 'DE' }, zoom: null });
  assert.deepEqual(decodeHash(''), INITIAL);
  assert.equal(decodeHash('#days=12').days, 30);
  assert.equal(decodeHash('#days=1').days, 1);
  assert.equal(decodeHash('#days=0').days, 30);
  assert.equal(decodeHash('#days=1.5').days, 30);
  assert.equal(encodeHash(V({ days: 1, sel: null })), 'days=1');
  assert.equal(decodeHash('#country=de').sel, null);
  assert.deepEqual(decodeHash('#days=90&tab=heat&page=/k2/day-9/&device=phone'), { days: 90, sel: { kind: 'page', key: '/k2/day-9/' }, zoom: null });
  assert.equal(decodeHash('#page=/admin/').sel, null);
  assert.deepEqual(decodeHash('#source=%28direct%29').sel, { kind: 'source', key: '(direct)' });
  assert.deepEqual(decodeHash('#page=/a/&country=DE').sel, { kind: 'page', key: '/a/' });
  assert.doesNotThrow(() => decodeHash('#days=30&page=%E0%A4%A'));
  for (const v of [V({ days: 1, sel: { kind: 'page', key: '/k2/day-9/' } }), V({ days: 7, sel: { kind: 'country', key: 'DE' } }), V({ days: 365, sel: { kind: 'source', key: '(direct)' } }), V({ days: 90, sel: { kind: 'page', key: '/k2/day-9/' } })]) {
    assert.deepEqual(decodeHash(encodeHash(v)), { ...v, zoom: null });
  }
});

test('a source key follows the server rule: (direct) or lowercase host characters', () => {
  assert.ok(validSelection('source', 'a'.repeat(80)));
  assert.ok(validSelection('source', 'l.facebook.com'));
  assert.equal(validSelection('source', 'Google.com'), null);
  assert.equal(validSelection('source', 'https://x/'), null);
  assert.equal(validSelection('source', '(other)'), null);
  assert.equal(decodeHash('#source=Google.com').sel, null);
});

test('decodeHash tidies a hand-typed page path the way the server does', () => {
  assert.deepEqual(decodeHash('#page=/K2/Day-9').sel, { kind: 'page', key: '/k2/day-9/' });
  assert.deepEqual(decodeHash('#page=/map/?x=1').sel, { kind: 'page', key: '/map/' });
  assert.equal(decodeHash('#page=/Admin/x').sel, null);
});

test('reduce ignores a selection the store would refuse', () => {
  const v = V({ days: 30 });
  assert.equal(reduce(v, { type: 'select', sel: { kind: 'page', key: '//16843009/' } }), v);
  assert.equal(reduce(v, { type: 'select', sel: { kind: 'page', key: 'https://x.com/' } }), v);
  assert.equal(reduce(v, { type: 'select', sel: { kind: 'country', key: 'de' } }), v);
  const map = { kind: 'page', key: '/map/' } as const;
  const picked = reduce(v, { type: 'select', sel: map });
  assert.deepEqual(picked.sel, map);
  assert.equal(reduce(picked, { type: 'select', sel: map }).sel, null);
});
