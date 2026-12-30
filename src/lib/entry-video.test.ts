import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { entryVideo } from './entry-video.ts';

const root = mkdtempSync(join(tmpdir(), 'cleatus-entry-video-'));
after(() => rmSync(root, { recursive: true, force: true }));
const put = (path: string, bytes: Uint8Array | string) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), bytes); };
const still = await sharp({ create: { width: 72, height: 128, channels: 3, background: '#357' } }).jpeg().toBuffer();

test('a joined video is played at the shape of its still', () => {
  put('assets/photos/t/e/01-boats.jpg', still);
  put('public/video/t/e/01-boats.mp4', 'x');
  assert.deepEqual(entryVideo('/photos/t/e/01-boats.jpg', root), { src: '/video/t/e/01-boats.mp4', w: 72, h: 128 });
});

test('with no video there, or a still that can’t be read, there is nothing to play and nothing breaks', () => {
  put('assets/photos/t/e/02-left-out.jpg', still);
  assert.equal(entryVideo('/photos/t/e/02-left-out.jpg', root), null);
  put('assets/photos/t/e/03-odd.jpg', 'not a picture');
  put('public/video/t/e/03-odd.mp4', 'x');
  assert.equal(entryVideo('/photos/t/e/03-odd.jpg', root), null);
  put('public/video/t/e/04-gone.mp4', 'x');
  assert.equal(entryVideo('/photos/t/e/04-gone.jpg', root), null);
  assert.equal(entryVideo('', root), null);
});
