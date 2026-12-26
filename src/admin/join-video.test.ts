import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { groupParts, joinVideos } from '../../scripts/join-video.ts';
import { partsOf } from './video-rules.ts';

const fixture = (name: string) => readFileSync(new URL(`./fixtures/video/${name}`, import.meta.url));
const full = fixture('full.mp4');

test('parts are gathered by video and put in order', () => {
  assert.deepEqual(groupParts([
    'pictures/b/01-x.mp4.p02', 'pictures/a/02-y.mp4.p01', 'pictures/b/01-x.mp4.p10', 'pictures/b/01-x.mp4.p01',
    'pictures/b/.DS_Store', 'pictures/b/01-x.mp4', 'pictures/b/01-x.mp4.p1',
  ]), [
    { video: 'pictures/a/02-y.mp4', parts: ['pictures/a/02-y.mp4.p01'], complete: true },
    { video: 'pictures/b/01-x.mp4', parts: ['pictures/b/01-x.mp4.p01', 'pictures/b/01-x.mp4.p02', 'pictures/b/01-x.mp4.p10'], complete: false },
  ]);
  assert.equal(groupParts(['a.mp4.p02'])[0].complete, false);
  assert.deepEqual(groupParts([]), []);
});

let root = '';
const warnings: string[] = [];
const join_ = () => joinVideos(root, (m) => warnings.push(m));
const joined = (name: string) => join(root, 'public/video/pictures/hanoi', name);
function store(name: string, bytes: Buffer, size = 100_000) {
  const dir = join(root, 'assets/video/pictures/hanoi');
  mkdirSync(dir, { recursive: true });
  partsOf(bytes.length, size).forEach((p, i) => writeFileSync(join(dir, `${name}.p0${i + 1}`), bytes.subarray(p.start, p.end)));
  return dir;
}
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'cleatus-join-test-')); warnings.length = 0; });
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('a site with no videos is fine', async () => {
  assert.deepEqual(await join_(), { videos: 0, made: 0, removed: 0, skipped: [] });
  assert.equal(existsSync(join(root, 'public/video')), false);
});

test('a video is joined byte for byte, and left alone the next time', async () => {
  store('01-x.mp4', full);
  assert.deepEqual(await join_(), { videos: 1, made: 1, removed: 0, skipped: [] });
  assert.ok(readFileSync(joined('01-x.mp4')).equals(full));
  assert.deepEqual(readdirSync(dirname(joined('x'))), ['01-x.mp4']); // nothing half-written beside it
  const { mtimeMs } = statSync(joined('01-x.mp4'));
  assert.deepEqual(await join_(), { videos: 1, made: 0, removed: 0, skipped: [] });
  assert.equal(statSync(joined('01-x.mp4')).mtimeMs, mtimeMs);
});

test('a joined file of the wrong length is made again', async () => {
  store('01-x.mp4', full);
  mkdirSync(dirname(joined('x')), { recursive: true });
  writeFileSync(joined('01-x.mp4'), 'half a video');
  assert.equal((await join_()).made, 1);
  assert.ok(readFileSync(joined('01-x.mp4')).equals(full));
});

test('a video that doesn’t pass is skipped with a warning, and the rest still joined', async () => {
  store('01-x.mp4', full);
  store('02-phone.mp4', fixture('phone-original.mp4'));
  store('03-short.mp4', full.subarray(0, full.length - 5));
  const dir = store('04-gap.mp4', full);
  rmSync(join(dir, '04-gap.mp4.p02'));
  const out = await join_();
  assert.deepEqual([out.videos, out.made], [1, 1]);
  assert.deepEqual(out.skipped, ['02-phone.mp4', '03-short.mp4', '04-gap.mp4'].map((n) => `pictures/hanoi/${n}`));
  assert.equal(warnings.length, 3);
  assert.deepEqual(readdirSync(dirname(joined('x'))), ['01-x.mp4']);
});

test('when a video’s parts go, the joined file goes, and its folder when that is empty', async () => {
  const dir = store('01-x.mp4', full);
  await join_();
  rmSync(dir, { recursive: true });
  assert.deepEqual(await join_(), { videos: 0, made: 0, removed: 1, skipped: [] });
  assert.equal(existsSync(dirname(joined('x'))), false);
});
