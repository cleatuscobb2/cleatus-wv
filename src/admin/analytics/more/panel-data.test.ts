import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inOrder, GAP_ORDER, GAP_NAMES, VISIT_ORDER, cameFromRows, vercelCompare } from './panel-data.ts';
import type { VercelResult } from '../types.ts';

test('inOrder fills the missing keys with 0', () => {
  const rows = inOrder([{ key: '2-7', value: 3 }], GAP_ORDER);
  assert.equal(rows.length, 5);
  assert.deepEqual(rows.map((r) => r.key), GAP_ORDER);
  assert.deepEqual(rows.map((r) => r.value), [0, 3, 0, 0, 0]);
  assert.ok(GAP_ORDER.every((k) => GAP_NAMES[k]));
  assert.deepEqual(VISIT_ORDER, ['1', '2', '3-5', '6-10', '11+']);
});

test('cameFromRows merges sites and pages, sorted and cut', () => {
  const titleOf = (p: string) => `Title of ${p}`;
  const rows = cameFromRows({
    referrers: [{ key: '(direct)', value: 9 }, { key: 'google.com', value: 4 }],
    cameFrom: [{ key: '/a/', value: 6 }, { key: '/b/', value: 1 }],
  }, titleOf);
  assert.deepEqual(rows.map((r) => r.value), [9, 6, 4, 1]);
  assert.equal(rows[0].label, 'Direct or unknown');
  assert.equal(rows[1].label, 'Title of /a/');
  assert.equal(rows[2].label, 'google.com');
  const many = cameFromRows({ referrers: Array.from({ length: 10 }, (_, i) => ({ key: `s${i}.com`, value: i + 1 })), cameFrom: [] }, titleOf);
  assert.equal(many.length, 8);
  assert.equal(many[0].value, 10);
  assert.equal(cameFromRows({ referrers: [], cameFrom: [] }, titleOf).length, 0);
});

type Ok = Extract<VercelResult, { status: 'ok' }>;
const ok = (series: Ok['series']): Ok => ({ status: 'ok', days: 30, series, countries: [], pages: [], referrers: [], browsers: [], systems: [], devices: [] });

test('vercelCompare counts only the days since Vercel first saw views', () => {
  const v = ok([
    { day: '2026-12-01', views: 0, visitors: 0 },
    { day: '2026-12-02', views: 80, visitors: 40 },
    { day: '2026-12-03', views: 120, visitors: 50 },
  ]);
  const ours = [
    { day: '2026-12-01', views: 70 }, { day: '2026-12-02', views: 100 }, { day: '2026-12-03', views: 150 },
  ];
  const c = vercelCompare(v, ours);
  assert.ok(c);
  assert.equal(c.first, '2026-12-02');
  assert.equal(c.theirs, 200);
  assert.equal(c.ours, 250);
  assert.equal(c.apartPct, 25); // pct(|200 - 250|, 200)
});

test('vercelCompare of no counted days is null', () => {
  assert.equal(vercelCompare(ok([]), []), null);
  assert.equal(vercelCompare(ok([{ day: '2026-12-01', views: 0, visitors: 0 }]), [{ day: '2026-12-01', views: 5 }]), null);
});
