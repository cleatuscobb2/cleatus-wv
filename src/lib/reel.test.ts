import { after, beforeEach, mock, test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { reelProblems, reelsLoader, shownReel } from './reel.ts';

const root = mkdtempSync(join(tmpdir(), 'cleatus-reel-'));
after(() => rmSync(root, { recursive: true, force: true }));
const put = (path: string, bytes: Uint8Array | string) => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), bytes); };
const jpeg = (width: number, height: number) => sharp({ create: { width, height, channels: 3, background: '#357' } }).jpeg().toBuffer();
const [tall, wide] = [await jpeg(816, 1088), await jpeg(1280, 720)];
const reel = (trip = 'some-trip', n = '01') => Object.fromEntries(
  ['tall', 'wide'].map((s) => [s, { src: `/video/reels/${trip}/${n}-${s}.mp4`, still: `/photos/reels/${trip}/${n}-${s}.jpg` }]),
) as { tall: { src: string; still: string }; wide: { src: string; still: string } };

let said: string[] = [];
mock.method(console, 'warn', (line: string) => { said.push(line); });
beforeEach(() => {
  said = [];
  for (const d of ['assets', 'public', 'src']) rmSync(join(root, d), { recursive: true, force: true });
  put('assets/photos/reels/some-trip/01-tall.jpg', tall);
  put('assets/photos/reels/some-trip/01-wide.jpg', wide);
  for (const s of ['tall', 'wide']) put(`public/video/reels/some-trip/01-${s}.mp4`, 'x');
});

test('a reel with everything there is shown, each cut at its own shape', () => {
  assert.deepEqual(shownReel('some-trip', reel(), root), {
    tall: { src: '/video/reels/some-trip/01-tall.mp4', still: '/photos/reels/some-trip/01-tall.jpg', w: 816, h: 1088 },
    wide: { src: '/video/reels/some-trip/01-wide.mp4', still: '/photos/reels/some-trip/01-wide.jpg', w: 1280, h: 720 },
  });
  assert.deepEqual(said, []);
});

test('a trip without one says nothing about it', () => {
  assert.equal(shownReel('some-trip', undefined, root), null);
  assert.deepEqual(said, []);
});

test('with any one of its files missing or wrong, the photo stays, and the build is told why', () => {
  const no = (spoil: () => void, why: RegExp) => {
    spoil();
    said = [];
    assert.equal(shownReel('some-trip', reel(), root), null);
    assert.match(said.join('\n'), why);
  };
  no(() => rmSync(join(root, 'public/video/reels/some-trip/01-wide.mp4')), /01-wide\.mp4 isn’t there/);
  put('public/video/reels/some-trip/01-wide.mp4', 'x');
  no(() => put('assets/photos/reels/some-trip/01-wide.jpg', tall), /816 by 1088/);
  no(() => put('assets/photos/reels/some-trip/01-wide.jpg', 'not a picture'), /keeps its photo/);
  no(() => rmSync(join(root, 'assets/photos/reels/some-trip/01-wide.jpg')), /keeps its photo/);
});

test('a reel’s file changed by hand can’t put another file on the page', () => {
  put('assets/photos/reels/other-trip/01-tall.jpg', tall);
  put('public/video/reels/other-trip/01-tall.mp4', 'x');
  const mine = reel();
  for (const cut of [
    reel('other-trip').tall, mine.wide, { ...mine.tall, src: mine.wide.src }, { ...mine.tall, src: 'https://example.com/x.mp4' },
    { ...mine.tall, still: '/photos/reels/some-trip/../some-trip/01-tall.jpg' }, { src: '', still: '' },
  ]) assert.equal(shownReel('some-trip', { ...mine, tall: cut }, root), null, JSON.stringify(cut));
});

/** Runs the loader as Astro would, with a schema that wants both cuts. */
async function load(watcher?: EventEmitter) {
  const kept = new Map<string, unknown>();
  const warned: string[] = [];
  await reelsLoader(root).load({
    store: { clear: () => kept.clear(), set: ({ id, data }: { id: string; data: unknown }) => kept.set(id, data) },
    parseData: async ({ id, data }: { id: string; data: Record<string, unknown> }) => {
      if (!data.tall || !data.wide) throw new Error(`reels → ${id} data does not match\nmore`);
      return data;
    },
    logger: { warn: (line: string) => warned.push(line) }, watcher,
  } as never);
  return { kept, warned };
}

test('reels are read by trip, and one that can’t be made out is left out with a warning', async () => {
  put('src/content/reels/some-trip.json', JSON.stringify(reel()));
  put('src/content/reels/half.json', '{ "title": "Ha');
  put('src/content/reels/empty.json', '');
  put('src/content/reels/null.json', 'null');
  put('src/content/reels/short.json', '{ "tall": {} }');
  put('src/content/reels/notes.txt', 'not a reel');
  const { kept, warned } = await load();
  assert.deepEqual([...kept.keys()], ['some-trip']);
  assert.equal(warned.length, 4);
  assert.ok(warned.every((w) => w.includes('keeps its photo') && !w.includes('\n')));
});

test('no folder of reels is no reels', async () => {
  const { kept, warned } = await load();
  assert.deepEqual([kept.size, warned], [0, []]);
});

test('while the site runs on the laptop, a reel saved or taken off is seen', async () => {
  const watcher = new EventEmitter();
  const { kept } = await load(watcher);
  const file = join(root, 'src/content/reels/some-trip.json');
  const settle = () => new Promise((r) => setTimeout(r, 20));
  put('src/content/reels/some-trip.json', JSON.stringify(reel()));
  watcher.emit('add', join(root, 'src/content/trips/other.mdx'));
  await settle();
  assert.equal(kept.size, 0);
  watcher.emit('add', file);
  await settle();
  assert.deepEqual([...kept.keys()], ['some-trip']);
  rmSync(file);
  watcher.emit('unlink', file);
  await settle();
  assert.equal(kept.size, 0);
});

test('a built page’s reel is checked: its files are there, its still comes first, and no video comes with the page', () => {
  const { tall: t, wide: w } = reel();
  const page = (over: { video?: string; img?: string; more?: string } = {}) => `<main><div class="reel" role="group" data-reel data-tall="${over.video ?? t.src}" data-wide="${w.src}">`
    + `<picture><source media="(max-width: 1px)" srcset="${t.still}" width="816" height="1088"><img src="${w.still}" alt="" ${over.img ?? 'loading="eager" fetchpriority="high"'}></picture>${over.more ?? ''}</div></main>`;
  const all = () => true;
  assert.deepEqual(reelProblems(page(), all), []);
  assert.deepEqual(reelProblems('<main><div class="hero"><img src="/x.jpg"></div></main>', () => false), []);
  assert.match(reelProblems(page(), (p) => p !== t.still).join(), /isn’t there: .*01-tall\.jpg/);
  assert.match(reelProblems(page(), (p) => p !== w.src).join(), /isn’t there: .*01-wide\.mp4/);
  assert.match(reelProblems(page({ video: '' }), all).join(), /isn’t there: none/);
  assert.match(reelProblems(page({ img: 'loading="lazy"' }), all).join(), /still first/);
  assert.match(reelProblems(page({ more: `<video src="${t.src}"></video>` }), all).join(), /before the page is up/);
  assert.match(reelProblems(`<link rel="preload" href="${w.src}">${page()}`, all).join(), /before the page is up/);
});
