/** How they got to an entry's place: one line of its frontmatter, written and read back. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineBefore, readMeta, splitFrontmatter, upsertLine, wayLine } from './frontmatter.ts';

const head = `---\ntitle: "Hanoi"\nslug: "hanoi"\ndate: 2026-12-24\ntrip: "vietnam"\nauthor: ["andy"]\ntags: []\nbethCried: false`;
const file = (h: string) => `${h}\ndraft: false\n---\n\nWords.\n`;
const place = 'location: {"name":"Hanoi","lat":21.03,"lng":105.85}';

test('it goes under the place, or the meters, or Beth crying, whichever the entry has last', () => {
  const add = (h: string) => upsertLine(h, 'arrivedBy', wayLine('boat'), lineBefore(h, 'arrivedBy')).split('\n').slice(-2);
  assert.deepEqual(add(`${head}\nmeters: {"fun":2}\n${place}`), [place, 'arrivedBy: "boat"']);
  assert.deepEqual(add(`${head}\nmeters: {"fun":2}`), ['meters: {"fun":2}', 'arrivedBy: "boat"']);
  assert.deepEqual(add(head), ['bethCried: false', 'arrivedBy: "boat"']);
});

test('what is written is read back, by hand or by the editor, and can be changed and taken off', () => {
  const h = `${head}\n${place}\narrivedBy: "boat"`;
  assert.equal(readMeta(file(h)).arrivedBy, 'boat');
  assert.equal(readMeta(file(h.replace('"boat"', 'boat'))).arrivedBy, 'boat');
  assert.equal(readMeta(file(head)).arrivedBy, null);
  const changed = upsertLine(h, 'arrivedBy', wayLine('train'), lineBefore(h, 'arrivedBy'));
  assert.equal(readMeta(file(changed)).arrivedBy, 'train');
  assert.equal(upsertLine(h, 'arrivedBy', wayLine('')), `${head}\n${place}\n`);
  assert.equal(splitFrontmatter(file(changed)).rest, '\n---\n\nWords.\n');
});

test('nothing but the seven choices is ever written', () => {
  assert.equal(wayLine(null), null);
  for (const bad of ['camel', 'Plane', 3, ['bus'], 'bus"\ndraft: true']) assert.throws(() => wayLine(bad), /one of the choices/);
});
