import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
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

test('a joined file of the right length but the wrong bytes is made again', async () => {
  store('01-x.mp4', full);
  const phone = fixture('phone-original.mp4');
  mkdirSync(dirname(joined('x')), { recursive: true });
  writeFileSync(joined('01-x.mp4'), Buffer.concat([phone, Buffer.alloc(full.length - phone.length)]));
  assert.deepEqual(await join_(), { videos: 1, made: 1, removed: 0, skipped: [] });
  assert.ok(readFileSync(joined('01-x.mp4')).equals(full));
});

test('a joined file whose own parts don’t pass is removed, with a warning', async () => {
  const phone = fixture('phone-original.mp4');
  store('01-x.mp4', phone);
  mkdirSync(dirname(joined('x')), { recursive: true });
  writeFileSync(joined('01-x.mp4'), phone);
  assert.deepEqual(await join_(), { videos: 0, made: 0, removed: 1, skipped: ['pictures/hanoi/01-x.mp4'] });
  assert.equal(existsSync(joined('01-x.mp4')), false);
  assert.equal(warnings.length, 1);
});

test('a phone’s file as a later part, or slipped in among the frames, is caught when they are joined', async () => {
  const phone = fixture('phone-original.mp4');
  const dir = store('01-x.mp4', full);
  writeFileSync(join(dir, '01-x.mp4.p03'), phone);
  store('02-y.mp4', full);
  writeFileSync(join(dir, '02-y.mp4.p04'), phone);
  assert.deepEqual((await join_()).skipped, ['pictures/hanoi/01-x.mp4', 'pictures/hanoi/02-y.mp4']);
});

const link = (target: string, path: string) => {
  try { symlinkSync(target, path, 'junction'); return true; } catch { return false; }
};

test('nothing is written or removed through a link', async (t) => {
  const outside = join(root, 'outside');
  mkdirSync(outside);
  for (const name of ['keep.mp4', 'keep.mp4.1.tmp']) writeFileSync(join(outside, name), 'mine');
  store('01-x.mp4', full);

  mkdirSync(join(root, 'public'));
  if (!link(outside, join(root, 'public/video'))) return t.skip('links can’t be made here');
  assert.deepEqual(await join_(), { videos: 0, made: 0, removed: 0, skipped: [] });
  assert.equal(warnings.length, 1);
  assert.deepEqual(readdirSync(outside).sort(), ['keep.mp4', 'keep.mp4.1.tmp']);

  // The same for a folder further in.
  rmSync(join(root, 'public/video'));
  mkdirSync(join(root, 'public/video'));
  assert.ok(link(outside, join(root, 'public/video/pictures')));
  assert.deepEqual((await join_()).skipped, ['pictures/hanoi/01-x.mp4']);
  assert.deepEqual(readdirSync(outside).sort(), ['keep.mp4', 'keep.mp4.1.tmp']);
});

test('half-written files from a run that was stopped are cleared away', async () => {
  store('01-x.mp4', full);
  const dir = dirname(joined('x'));
  mkdirSync(dir, { recursive: true });
  const gone = 2 ** 30; // no program has a number this high
  for (const n of [`01-x.mp4.${gone}.tmp`, `01-x.mp4.${gone}-3.tmp`, `02-y.mp4.${process.pid}-1.tmp`, `03-z.mp4.${process.pid}-2.tmp`, 'notes.tmp']) writeFileSync(join(dir, n), 'half');
  const old = new Date(Date.now() - 2 * 3_600_000);
  utimesSync(join(dir, `03-z.mp4.${process.pid}-2.tmp`), old, old);
  await join_();
  // Kept: one a running program may still be writing, and one this never made.
  assert.deepEqual(readdirSync(dir).sort(), ['01-x.mp4', `02-y.mp4.${process.pid}-1.tmp`, 'notes.tmp']);
});

test('two runs at once both leave the video in place', async () => {
  store('01-x.mp4', full);
  for (let i = 0; i < 10; i++) {
    rmSync(join(root, 'public'), { recursive: true, force: true });
    await Promise.all([join_(), join_()]);
    assert.ok(readFileSync(joined('01-x.mp4')).equals(full));
    assert.deepEqual(readdirSync(dirname(joined('x'))), ['01-x.mp4']);
  }
});
