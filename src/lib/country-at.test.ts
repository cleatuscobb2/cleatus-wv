import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countryOf } from './country-at.ts';

test('countryOf finds the country holding a point', () => {
  assert.equal(countryOf(105.85, 21.03), 'VN');
  assert.equal(countryOf(134, -25), 'AU');
});

test('countryOf is null in mid-ocean', () => {
  assert.equal(countryOf(-30, 0), null);
});
