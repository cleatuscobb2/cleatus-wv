import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countAt } from './motion.ts';

test('countAt eases out over 700ms and lands on the value', () => {
  assert.equal(countAt(0, 100, 0), 0);
  assert.equal(countAt(0, 100, 700), 100);
  assert.equal(countAt(0, 100, 350), 88);
  assert.equal(countAt(0, 100, 0, 700, true), 100);
  assert.equal(countAt(100, 40, 9999), 40);
});
