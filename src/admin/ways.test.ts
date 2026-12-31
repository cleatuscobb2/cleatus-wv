/** How they got to an entry's place: one line of its frontmatter, written and read back. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lineBefore, readMeta, replaceLine, splitFrontmatter, upsertLine, viaLine, viaUnread, wayLine } from './frontmatter.ts';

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

const PHU_QUOC = { name: 'Phu Quoc', lat: 10.17, lng: 103.99, by: 'plane' };
const DA_NANG = { name: 'Da Nang', lat: 16.04, lng: 108.2, by: 'plane' };

test('the stops on the way sit between the place and how they got here, and are read back', () => {
  const add = (h: string, key: 'via' | 'arrivedBy', v: string | null) => upsertLine(h, key, v, lineBefore(h, key));
  const via = viaLine([PHU_QUOC, DA_NANG])!;
  const both = add(add(`${head}\n${place}`, 'arrivedBy', wayLine('car')), 'via', via);
  assert.deepEqual(both.split('\n').slice(-3), [place, `via: ${via}`, 'arrivedBy: "car"']);
  assert.equal(add(add(`${head}\n${place}`, 'via', via), 'arrivedBy', wayLine('car')), both);
  assert.deepEqual(readMeta(file(both)).via, [PHU_QUOC, DA_NANG]);
  assert.deepEqual(readMeta(file(head)).via, []);
  assert.equal(add(both, 'via', viaLine([])), `${head}\n${place}\narrivedBy: "car"`);
});

test('a stop on the way has a name, a position and one of the seven choices, or it is not written', () => {
  assert.equal(viaLine(null), null);
  assert.equal(viaLine([]), null);
  // How they got to it can be left unsaid; whatever else the page sends is not kept.
  assert.equal(viaLine([{ ...PHU_QUOC, name: ' Phu Quoc ', by: '', source: 'found', draft: true }]), '[{"name":"Phu Quoc","lat":10.17,"lng":103.99}]');
  for (const bad of ['Phu Quoc', [{ name: 'Phu Quoc' }], [{ lat: 1, lng: 2 }], [null], [{ ...PHU_QUOC, by: 'camel' }], [{ ...PHU_QUOC, lat: 99 }], Array(7).fill(PHU_QUOC)]) {
    assert.throws(() => viaLine(bad), Error, JSON.stringify(bad));
  }
});

test('a line written by hand that this can’t read is known for one', () => {
  assert.equal(viaUnread(head), false);
  assert.equal(viaUnread(`${head}\nvia: ${viaLine([PHU_QUOC])}`), false);
  for (const by of ['via: [{ name: Doha, lat: 25.29, lng: 51.53, by: plane }]', `via: ${viaLine([PHU_QUOC])} # layover`, 'via:\n  - name: Doha\n    lat: 25.29', 'via: [null]']) {
    assert.equal(viaUnread(`${head}\n${by}`), true, by);
    assert.deepEqual(readMeta(file(`${head}\n${by}`)).via, []);
  }
});

test('a dollar sign in a name is only a dollar sign', () => {
  for (const name of ['Cafe $$', "A$'B", '$& Sons']) {
    const via = viaLine([{ ...PHU_QUOC, name }])!;
    const twice = upsertLine(upsertLine(head, 'via', viaLine([DA_NANG])), 'via', via);
    assert.equal(readMeta(file(twice)).via[0].name, name);
  }
  assert.ok(replaceLine('title: "x"', 'title', '"$1 a night"').endsWith('"$1 a night"'));
});

test('nothing but the seven choices is ever written', () => {
  assert.equal(wayLine(null), null);
  for (const bad of ['camel', 'Plane', 3, ['bus'], 'bus"\ndraft: true']) assert.throws(() => wayLine(bad), /one of the choices/);
});
