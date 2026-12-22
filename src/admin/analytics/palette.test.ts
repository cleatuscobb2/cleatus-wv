import { test } from 'node:test';
import assert from 'node:assert/strict';
import { vizVars, heatStep } from './palette.ts';

test('vizVars names every colour once', () => {
  const v = vizVars();
  const want = '--an-ground --an-panel --an-rule --an-axis --an-text --an-muted --an-link --an-series --an-context --an-beam --an-heat-1 --an-heat-2 --an-heat-3 --an-heat-4 --an-heat-5 --an-empty --an-hot --an-good --an-warn --an-poor --an-up --an-down'.split(' ');
  assert.deepEqual(Object.keys(v).sort(), [...want].sort());
  for (const val of Object.values(v)) assert.match(val, /^#[0-9a-f]{6}$/);
});

test('heatStep', () => {
  assert.equal(heatStep(0, 100), 0);
  assert.equal(heatStep(100, 100), 5);
  assert.equal(heatStep(1, 100), 1);
  assert.equal(heatStep(25, 100), 3);
  assert.equal(heatStep(4, 100), 1);
  assert.equal(heatStep(5, 0), 0);
});
