import { test } from 'node:test';
import assert from 'node:assert/strict';
import { flowData, flowLayout, pageJourneys } from './flow.ts';
import type { Journey } from '../types.ts';

const sum = (xs: { value: number }[]) => xs.reduce((s, x) => s + x.value, 0);

// Ten distinct from-pages, each to one of two pages.
const TEN: Journey[] = Array.from({ length: 10 }, (_, i) => ({ from: `/p${i}/`, to: i % 2 ? '/x/' : '/y/', value: 20 - i }));

test('flowData folds the tail', () => {
  const d = flowData(TEN, null);
  assert.equal(d.from.length, 8);
  assert.deepEqual(d.from.slice(0, 7).map((r) => r.key), ['/p0/', '/p1/', '/p2/', '/p3/', '/p4/', '/p5/', '/p6/']);
  assert.equal(d.from[7].key, '');
  assert.equal(d.from[7].value, 13 + 12 + 11);
  const total = sum(TEN);
  assert.equal(sum(d.from), total);
  assert.equal(sum(d.to), total);
  assert.equal(sum(d.links), total);
  // /p7/ and /p9/ both go to /x/ and fold to Other: one merged link.
  const otherToX = d.links.filter((l) => l.from === '' && l.to === '/x/');
  assert.equal(otherToX.length, 1);
  assert.equal(otherToX[0].value, 13 + 11);
});

test('flowData with a focus keeps only journeys touching that page', () => {
  const js: Journey[] = [
    { from: '/a/', to: '/b/', value: 5 }, { from: '/b/', to: '/c/', value: 4 }, { from: '/c/', to: '/d/', value: 3 }, { from: '/d/', to: '/b/', value: 2 },
  ];
  const d = flowData(js, '/b/');
  assert.equal(sum(d.links), 5 + 4 + 2);
  assert.ok(d.links.every((l) => l.from === '/b/' || l.to === '/b/'));
  assert.ok(!d.from.some((r) => r.key === '/c/'));
});

test('flowData of nothing, and its layout', () => {
  const d = flowData([], null);
  assert.deepEqual(d, { from: [], to: [], links: [] });
  assert.deepEqual(flowLayout(d, 300), { nodes: [], links: [] });
});

test('flowLayout fills each side and the links fill their nodes', () => {
  const d = flowData(TEN, null);
  const height = 320, gap = 6;
  const { nodes, links } = flowLayout(d, height, gap);
  assert.equal(nodes.filter((n) => n.side === 'from').at(-1)?.key, '');
  for (const side of ['from', 'to'] as const) {
    const ns = nodes.filter((n) => n.side === side);
    const total = ns.reduce((s, n) => s + n.h, 0);
    assert.ok(Math.abs(total - (height - gap * (ns.length - 1))) < 0.01, `${side} heights`);
    // In value order, Other last.
    const keys = ns.map((n) => n.key);
    if (keys.includes('')) assert.equal(keys[keys.length - 1], '');
    const named = ns.filter((n) => n.key !== '');
    for (let i = 1; i < named.length; i++) assert.ok(named[i - 1].value >= named[i].value);
    // Laid out top to bottom with the gap between.
    for (let i = 1; i < ns.length; i++) assert.ok(Math.abs(ns[i].y - (ns[i - 1].y + ns[i - 1].h + gap)) < 0.01);
  }
  for (const n of nodes.filter((x) => x.side === 'from')) {
    const w = links.filter((l) => l.from === n.key).reduce((s, l) => s + l.w, 0);
    assert.ok(Math.abs(w - n.h) < 0.01, `from ${n.key}`);
  }
  for (const n of nodes.filter((x) => x.side === 'to')) {
    const w = links.filter((l) => l.to === n.key).reduce((s, l) => s + l.w1, 0);
    assert.ok(Math.abs(w - n.h) < 0.01, `to ${n.key}`);
  }
});

test('flowLayout of a single journey', () => {
  const { nodes, links } = flowLayout(flowData([{ from: '/a/', to: '/b/', value: 3 }], null), 100);
  assert.equal(nodes.length, 2);
  assert.ok(nodes.every((n) => n.y === 0 && n.h === 100));
  assert.equal(links[0].w, 100);
});

test('pageJourneys adds the page detail\'s "came from" to the site\'s top steps that touch it', () => {
  const site: Journey[] = [
    { from: '/a/', to: '/p/', value: 5 }, { from: '/p/', to: '/b/', value: 3 }, { from: '/x/', to: '/y/', value: 9 },
  ];
  const got = pageJourneys(site, '/p/', [{ key: '/a/', value: 4 }, { key: '/c/', value: 2 }, { key: '/p/', value: 1 }]);
  assert.deepEqual(got, [
    { from: '/a/', to: '/p/', value: 5 }, // the larger of the two counts for the same step
    { from: '/p/', to: '/b/', value: 3 },
    { from: '/c/', to: '/p/', value: 2 },
  ]);
  assert.deepEqual(pageJourneys(site, '/q/', []), []);
  assert.deepEqual(pageJourneys(site, null, null), site.filter((j) => j.value > 0));
});
