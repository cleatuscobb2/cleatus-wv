import test from 'node:test';
import assert from 'node:assert/strict';
import { inEntries, sequence, MOST } from './sequence.ts';

const photo = (...names: string[]) => names.map((n) => `<Photo src="/photos/${n}.jpg" caption="" />`).join('\n\nWords.\n\n');
const p = (...names: string[]) => names.map((n) => `/photos/${n}.jpg`);
const wide = () => 2000;

test('a trip with plenty of entries gives the first photograph of each', () => {
  const texts = ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => photo(n, `${n}2`));
  assert.deepEqual(inEntries(texts), p('a', 'b', 'c', 'd', 'e', 'f'));
});

test('a trip with only a few gives every photograph in its entries, in reading order', () => {
  assert.deepEqual(inEntries([photo('a', 'a2'), undefined, 'No pictures today.', photo('b')]), p('a', 'a2', 'b'));
});

test('the card opens on the cover, and shows it once', () => {
  assert.deepEqual(sequence({ hero: p('b')[0], texts: [photo('a', 'b', 'c')], instagram: [], width: wide }), p('b', 'a', 'c'));
});

test('Instagram fills in only for a trip that is short of its own', () => {
  const short = sequence({ hero: null, texts: ['Words only.'], instagram: p('ig1', 'ig2'), width: wide });
  assert.deepEqual(short, p('ig1', 'ig2'));
  const texts = ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => photo(n));
  assert.ok(!sequence({ hero: null, texts, instagram: p('ig1'), width: wide }).includes(p('ig1')[0]));
});

test('a long trip is spread from its first photograph to its last', () => {
  const texts = Array.from({ length: 40 }, (_, i) => photo(`n${i}`));
  const got = sequence({ hero: null, texts, instagram: [], width: wide });
  assert.equal(got.length, MOST);
  assert.equal(new Set(got).size, MOST);
  assert.deepEqual([got[0], got[MOST - 1]], p('n0', 'n39'));
});

test('small old photographs give way to sharp ones, but not the cover, and not when they are all there is', () => {
  const small = (s: string) => (/hero|old/.test(s) ? 180 : 2000);
  assert.deepEqual(
    sequence({ hero: p('hero')[0], texts: [photo('old1', 'a', 'old2', 'b')], instagram: [], width: small }), p('hero', 'a', 'b'));
  assert.deepEqual(
    sequence({ hero: p('old1')[0], texts: [photo('old1', 'old2', 'old3')], instagram: [], width: small }), p('old1', 'old2', 'old3'));
});

test('a photograph nobody has measured is taken as it is', () => {
  assert.deepEqual(sequence({ hero: null, texts: [photo('a', 'b', 'c')], instagram: [], width: () => null }), p('a', 'b', 'c'));
});

test('a trip with nothing has nothing', () => {
  assert.deepEqual(sequence({ hero: null, texts: ['Words.'], instagram: [], width: wide }), []);
});
