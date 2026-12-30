/** Run with: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thumbOf } from './thumb.ts';

test('a photograph’s small copy is at its own address, and two that differ only in kind don’t share one', () => {
  assert.equal(thumbOf('/photos/japan-2022/onsen/01-a.jpg'), '/thumbs/japan-2022/onsen/01-a.jpg.webp');
  assert.notEqual(thumbOf('/photos/t/e/01-a.jpg'), thumbOf('/photos/t/e/01-a.png'));
});

test('what has no small copy is shown as it is', () => {
  for (const src of ['/photos/instagram/18033336634982532/1.jpg', '/photos/reels/japan-2022/01-tall.jpg', 'blob:abc', '/fonts/a.woff2']) assert.equal(thumbOf(src), src);
});
