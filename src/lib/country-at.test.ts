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

test('countryOf finds coastal places just outside the outlines', () => {
  assert.equal(countryOf(-9.1393, 38.7223), 'PT');
  assert.equal(countryOf(-9.1366, 38.7078), 'PT');
  assert.equal(countryOf(12.3155, 45.4408), 'IT');
  assert.equal(countryOf(12.5683, 55.6761), 'DK');
  assert.equal(countryOf(28.9784, 41.0082), 'TR');
  assert.equal(countryOf(-43.1729, -22.9068), 'BR');
  assert.equal(countryOf(107.0843, 20.9101), 'VN');
});

test('countryOf stays null far from any coast', () => {
  assert.equal(countryOf(-30, 0), null);
  assert.equal(countryOf(-40, 30), null);
});
