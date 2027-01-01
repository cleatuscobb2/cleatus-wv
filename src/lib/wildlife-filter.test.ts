import { test } from 'node:test';
import assert from 'node:assert/strict';
import { counts, fold, isSort, matches, order, type Card } from './wildlife-filter.ts';

const card = (kind: string, where: string, date: string, name: string, more = ''): Card =>
  ({ kind, where, date, name, text: fold(`${name} ${more}`) });
const cards = [
  card('mammals', 'Africa', '2018-10-12', 'Lion', 'Panthera leo Serengeti, Tanzania'),
  card('mammals', 'Asia', '2024-09-03', 'Orangutan', 'Sabah, Borneo'),
  card('birds', 'Oceania', '2026-06-06', 'Tūī', 'Auckland, New Zealand'),
  card('birds', 'Africa', '2018-10-24', 'L’Hoest’s bird', 'Bwindi, Uganda'),
];
const all = { kind: '', where: '', find: '' };
const names = (c: typeof all) => cards.filter((x) => matches(x, c)).map((x) => x.name);

test('a card shows when it fits everything chosen', () => {
  assert.equal(names(all).length, 4);
  assert.deepEqual(names({ ...all, kind: 'birds' }), ['Tūī', 'L’Hoest’s bird']);
  assert.deepEqual(names({ ...all, kind: 'birds', where: 'Africa' }), ['L’Hoest’s bird']);
  assert.deepEqual(names({ ...all, kind: 'birds', where: 'Asia' }), []);
});

test('searching forgives accents, capitals, apostrophes, spaces and the order of words', () => {
  assert.deepEqual(names({ ...all, find: 'tui' }), ['Tūī']);
  assert.deepEqual(names({ ...all, find: "l'hoest" }), ['L’Hoest’s bird']);
  assert.deepEqual(names({ ...all, find: '  TANZANIA   lion ' }), ['Lion']);
  assert.deepEqual(names({ ...all, find: 'lion borneo' }), []);
  assert.equal(names({ ...all, find: '   ' }).length, 4);
});

test('a chip counts what it would show with the other choices kept', () => {
  assert.deepEqual([...counts(cards, { ...all, where: 'Africa' }, 'kind')], [['', 2], ['mammals', 1], ['birds', 1]]);
  // Its own group's choice doesn't count against it.
  assert.equal(counts(cards, { ...all, kind: 'birds' }, 'kind').get('mammals'), 2);
  const where = counts(cards, { ...all, kind: 'mammals' }, 'where');
  assert.equal(where.get(''), 2);
  assert.equal(where.get('Oceania'), undefined);
});

test('the orders', () => {
  const by = (s: Parameters<typeof order>[1]) => order(cards, s).map((i) => cards[i].name);
  assert.deepEqual(by('kind'), cards.map((c) => c.name));
  assert.deepEqual(by('newest'), ['Tūī', 'Orangutan', 'L’Hoest’s bird', 'Lion']);
  assert.deepEqual(by('oldest'), ['Lion', 'L’Hoest’s bird', 'Orangutan', 'Tūī']);
  assert.deepEqual(by('name'), ['L’Hoest’s bird', 'Lion', 'Orangutan', 'Tūī']);
  const mixed = order(cards, 'shuffled', () => 0);
  assert.deepEqual([...mixed].sort(), [0, 1, 2, 3]);
  assert.notDeepEqual(mixed, [0, 1, 2, 3]);
  assert.ok(isSort('name') && !isSort('longest'));
});
