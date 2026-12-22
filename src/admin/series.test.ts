import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bucketSeries } from './series.ts';

test('bucketSeries keeps the total and caps the points', () => {
  assert.deepEqual(bucketSeries([1, 2, 3, 4, 5, 6], 3), [3, 7, 11]);
  assert.deepEqual(bucketSeries([1, 2, 3], 30), [1, 2, 3]);
  const b = bucketSeries(new Array(365).fill(1), 30);
  assert.equal(b.length, 30);
  assert.equal(b.reduce((a, c) => a + c, 0), 365);
  assert.deepEqual(bucketSeries([], 30), []);
});
