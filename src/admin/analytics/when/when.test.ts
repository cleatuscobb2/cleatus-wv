import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY_NAMES, DISPLAY_DAYS, peakCell, whenCells } from './when.ts';
import { heatStep } from '../palette.ts';

const zeros = () => Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));

test('whenCells is 7 days by 24 hours, Monday first', () => {
  const grid = whenCells(zeros());
  assert.equal(grid.length, 7);
  assert.ok(grid.every((row) => row.length === 24));
  assert.equal(grid[0][0].day, 1);
  assert.deepEqual(grid.map((r) => r[0].day), [...DISPLAY_DAYS]);
  assert.deepEqual(grid[3].map((c) => c.hour), Array.from({ length: 24 }, (_, h) => h));
  assert.equal(DAY_NAMES[grid[6][0].day], 'Sun');
});

test('whenCells steps use heatStep against the top value', () => {
  const h = zeros();
  h[2][14] = 23; h[2][15] = 1; h[0][3] = 10; h[6][23] = 40;
  const grid = whenCells(h);
  for (const row of grid) for (const c of row) assert.equal(c.step, heatStep(c.value, 40));
  const tue = grid[DISPLAY_DAYS.indexOf(2)];
  assert.equal(tue[14].value, 23);
  assert.equal(tue[14].label, 'Tue 14:00, 23 views');
  assert.equal(tue[15].label, 'Tue 15:00, 1 view');
  assert.equal(grid[DISPLAY_DAYS.indexOf(0)][3].label, 'Sun 03:00, 10 views');
  assert.deepEqual(peakCell(h), grid[DISPLAY_DAYS.indexOf(6)][23]);
});

test('whenCells of zeros: every step 0, no peak', () => {
  const grid = whenCells(zeros());
  assert.ok(grid.flat().every((c) => c.step === 0 && c.value === 0));
  assert.equal(grid[0][9].label, 'Mon 09:00, 0 views');
  assert.equal(peakCell(zeros()), null);
});

test('peakCell takes the first tie in display order', () => {
  const h = zeros();
  h[0][8] = 5; // Sunday, shown last
  h[3][20] = 5; // Wednesday
  h[1][22] = 5; // Monday, shown first
  const p = peakCell(h);
  assert.equal(p?.day, 1);
  assert.equal(p?.hour, 22);
});

test('whenCells copes with a short or broken grid', () => {
  const grid = whenCells([[1, 2], [] as number[]]);
  assert.equal(grid.length, 7);
  assert.ok(grid.every((row) => row.length === 24));
  assert.equal(grid[DISPLAY_DAYS.indexOf(0)][1].value, 2);
  assert.equal(grid.flat().filter((c) => c.value > 0).length, 2);
  assert.equal(peakCell([[NaN, -3]]), null);
});
