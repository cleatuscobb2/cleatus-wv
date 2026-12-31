import test from 'node:test';
import assert from 'node:assert/strict';
import { beat, joinFor, nextUp } from './film-row.ts';

test('a card holds its photograph about as long with two on the screen as with six', () => {
  for (const n of [1, 2, 3, 5, 6]) assert.equal(Math.round(beat(n) * n), 4200);
  assert.equal(beat(20), 700);
  assert.ok(Number.isFinite(beat(0)));
});

test('neighbours join differently, and so does a card from one turn to the next', () => {
  for (let card = 0; card < 15; card++) {
    for (let turn = 0; turn < 8; turn++) {
      assert.notEqual(joinFor(card, turn), joinFor(card + 1, turn));
      assert.notEqual(joinFor(card, turn), joinFor(card, turn + 1));
    }
  }
});

test('the turn goes to the longest waiting card that is on the screen and has its next photograph', () => {
  const card = (name: string, at: number, seen = true, ready = true) => ({ name, at, seen, ready });
  const row = [card('off', 1, false), card('waiting for its photo', 2, true, false), card('b', 5), card('a', 3)];
  assert.equal(nextUp(row)?.name, 'a');
  assert.equal(nextUp([card('first', 4), card('second', 4)])?.name, 'first');
  assert.equal(nextUp([card('off', 1, false)]), null);
  assert.equal(nextUp([]), null);
});
