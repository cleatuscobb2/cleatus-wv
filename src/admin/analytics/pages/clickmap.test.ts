import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KIND_LABEL, VIEWPORTS, clicksNear, defaultDevice, depthBands } from './clickmap.ts';

test('VIEWPORTS and KIND_LABEL', () => {
  assert.deepEqual(VIEWPORTS, { phone: 390, tablet: 820, desktop: 1280 });
  assert.equal(KIND_LABEL.link, 'Link');
  assert.equal(KIND_LABEL.dead, 'Nothing there');
});

test('defaultDevice picks the device with the most clicks', () => {
  const heat = { phone: [{ x: 1, y: 1, n: 2 }], tablet: [], desktop: [{ x: 1, y: 1, n: 3 }, { x: 2, y: 2, n: 2 }] };
  assert.equal(defaultDevice(heat), 'desktop');
});

test('defaultDevice with nothing counted gives phone', () => {
  assert.equal(defaultDevice({ phone: [], tablet: [], desktop: [] }), 'phone');
  assert.equal(defaultDevice({}), 'phone');
});

test('defaultDevice ties prefer phone, then tablet', () => {
  assert.equal(defaultDevice({ phone: [{ x: 0, y: 0, n: 5 }], tablet: [], desktop: [{ x: 0, y: 0, n: 5 }] }), 'phone');
  assert.equal(defaultDevice({ phone: [], tablet: [{ x: 0, y: 0, n: 5 }], desktop: [{ x: 0, y: 0, n: 5 }] }), 'tablet');
});

test('clicksNear sums cells within 1.5 across and 1.5 (tall) or 3 down', () => {
  const cells = [
    { x: 10, y: 20, n: 4 }, // centre 10.5, 20.5
    { x: 11, y: 20, n: 2 }, // centre 11.5: |11.5-10.5| = 1 < 1.5
    { x: 12, y: 20, n: 8 }, // centre 12.5: 2, out
    { x: 10, y: 22, n: 3 }, // dy 2: in when short, out when tall
    { x: 10, y: 23, n: 9 }, // dy 3: never (strict)
  ];
  assert.equal(clicksNear(cells, 10.5, 20.5, false), 4 + 2 + 3);
  assert.equal(clicksNear(cells, 10.5, 20.5, true), 4 + 2);
  assert.equal(clicksNear(cells, 40, 90, false), 0);
  assert.equal(clicksNear([], 1, 1, true), 0);
});

test('depthBands', () => {
  assert.deepEqual(depthBands({ 25: 90, 50: 70, 75: 40, 90: 20, 100: 10 }), [
    { from: 0, to: 0.25, reached: 90 }, { from: 0.25, to: 0.5, reached: 70 }, { from: 0.5, to: 0.75, reached: 40 },
    { from: 0.75, to: 0.9, reached: 20 }, { from: 0.9, to: 1, reached: 10 },
  ]);
});

test('depthBands of an empty record is empty', () => {
  assert.deepEqual(depthBands({}), []);
});

test('previewDoc drops scripts and module preloads, and sets the base for relative links', async () => {
  const { previewDoc } = await import('./clickmap.ts');
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><link rel="modulepreload" href="/_astro/a.js"><script type="module" src="/_astro/a.js"></script><link rel="stylesheet" href="/s.css"></head><body><p>Hi</p><SCRIPT>\nalert(1)\n</SCRIPT><script\n>x()</script ></body></html>';
  const out = previewDoc(html, '/a/b/');
  assert.ok(!/<script/i.test(out), out);
  assert.ok(!/modulepreload/.test(out), out);
  assert.match(out, /<head><base href="\/a\/b\/">/);
  assert.match(out, /<link rel="stylesheet" href="\/s.css">/);
  assert.match(out, /<p>Hi<\/p>/);
});

test('previewDoc adds a base even without a head tag', async () => {
  const { previewDoc } = await import('./clickmap.ts');
  assert.equal(previewDoc('<p>x</p>', '/a/'), '<base href="/a/"><p>x</p>');
});
