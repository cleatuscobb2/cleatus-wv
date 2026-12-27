import { test } from 'node:test';
import assert from 'node:assert/strict';
import yaml from 'js-yaml';
import {
  PictureError, checkPicture, nextPhotoNumber, photoPrefix, pictureEdits, picturePath, pictureText, readPicture, settleVideos,
  type PictureMeta,
} from './picture.ts';
import { MAX_PARTS, PART_BYTES } from './video-rules.ts';
import type { Receipt } from './receipt.ts';
import { TAGS } from '../data/tags.ts';

const SLUG = 'the-flower-wall';
const photo = (n: number, stem = 'img') => ({ src: `${photoPrefix(SLUG)}${String(n).padStart(2, '0')}-${stem}.jpg`, w: 2500, h: 1667, caption: '' });
const meta = (over: Partial<PictureMeta> = {}): PictureMeta => ({
  title: 'The flower wall', date: '2026-11-03', authors: ['andy'], tags: ['city', 'people'],
  location: { name: 'Lisbon', lat: 38.7223, lng: -9.1393 }, trip: null,
  photos: [{ src: '/photos/pictures/the-flower-wall/01-img-1234.jpg', w: 2500, h: 1667, caption: '' }],
  updates: [], draft: false, ...over,
});
const raw = (over: Record<string, unknown> = {}) => ({ ...meta(), body: 'Hello.', ...over });
const ctx = { slug: SLUG, tripIds: ['japan-2022', 'k2-2024'] };
const TOKEN = 'a'.repeat(40);

test('pictureText writes the frontmatter in this order', () => {
  assert.equal(pictureText(meta(), 'Hello.'), [
    '---',
    'title: "The flower wall"',
    'date: 2026-11-03',
    'authors: ["andy"]',
    'tags: ["city", "people"]',
    'location: {"name":"Lisbon","lat":38.7223,"lng":-9.1393}',
    'photos: [{"src":"/photos/pictures/the-flower-wall/01-img-1234.jpg","w":2500,"h":1667,"caption":""}]',
    'updates: []',
    'draft: false',
    '---',
    '',
    'Hello.',
  ].join('\n'));
});

test('pictureText omits the location line and writes the trip line when set', () => {
  const t = pictureText(meta({ location: null, trip: 'k2-2024' }), 'x');
  assert.ok(!t.includes('location:'));
  assert.match(t, /\ntrip: "k2-2024"\nphotos:/);
});

test('pictureText round-trips awkward text through js-yaml', () => {
  const awkward = 'Beth said "wow" \\ {braces} <b> # not a comment: ok 🎄  and a\nline break';
  const m = meta({ title: awkward, trip: 'k2-2024', updates: [{ date: '2026-12-01', text: awkward }] });
  const body = `${awkward}\n\n---\n\nsecond part\n`;
  const text = pictureText(m, body);

  const head = text.slice(4, text.indexOf('\n---', 3));
  const parsed = yaml.load(head, { schema: yaml.JSON_SCHEMA }) as Record<string, unknown>;
  assert.equal(parsed.title, awkward);
  assert.equal(parsed.date instanceof Date ? 'date' : String(parsed.date), '2026-11-03');
  assert.deepEqual(parsed.updates, m.updates);
  assert.deepEqual(parsed.photos, m.photos);
  assert.deepEqual(parsed.location, m.location);
  assert.deepEqual(parsed.authors, m.authors);

  const loaded = yaml.load(head) as Record<string, unknown>; // the default schema turns the date into a Date, as Astro sees it
  assert.equal((loaded.date as Date).toISOString().slice(0, 10), '2026-11-03');
  assert.equal(loaded.title, awkward);

  assert.deepEqual(readPicture(text), { meta: m, body });
});

test('a picture chosen for the globe says so in its file, and no other file changes', () => {
  const on = meta({ trip: 'k2-2024', onGlobe: true });
  assert.match(pictureText(on, 'x'), /\ntrip: "k2-2024"\nonGlobe: true\nphotos:/);
  assert.deepEqual(readPicture(pictureText(on, 'x')).meta, on);
  assert.ok(!pictureText(meta(), 'x').includes('onGlobe'));
  assert.ok(!('onGlobe' in readPicture(pictureText(meta(), 'x')).meta));
  assert.throws(() => readPicture(pictureText(on, 'x').replace('onGlobe: true', 'onGlobe: maybe')), PictureError);
});

test('checkPicture keeps the globe choice, and takes only true or false for it', () => {
  assert.equal(checkPicture(raw({ onGlobe: true }), ctx).meta.onGlobe, true);
  for (const off of [{}, { onGlobe: false }]) assert.ok(!('onGlobe' in checkPicture(raw(off), ctx).meta));
  assert.throws(() => checkPicture(raw({ onGlobe: 'yes' }), ctx), PictureError);
});

test('readPicture refuses a file that is not a picture', () => {
  assert.throws(() => readPicture('no frontmatter'), PictureError);
  assert.throws(() => readPicture('---\ntitle: "x"\n---\n\nbody'), PictureError);
});

test('checkPicture refuses an empty slug', () => {
  assert.throws(() => checkPicture(raw(), { ...ctx, slug: '' }), PictureError);
  assert.throws(() => checkPicture(raw(), { ...ctx, slug: 'Tokyo!' }), PictureError);
  assert.throws(() => checkPicture(raw(), { ...ctx, slug: 'a'.repeat(81) }), PictureError);
});

test('checkPicture accepts a good picture and returns it clean', () => {
  const out = checkPicture(raw({ trip: 'k2-2024' }), ctx);
  assert.deepEqual(out.problems, []);
  assert.deepEqual(out.meta, meta({ trip: 'k2-2024' }));
  assert.equal(out.body, 'Hello.');
});

test('checkPicture refuses components in the story', () => {
  const { problems } = checkPicture(raw({ body: 'Look:\n\n<Photo src="/photos/x/y/01-a.jpg" />' }), ctx);
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /plain text/);
});

test('checkPicture refuses components in an update', () => {
  const { problems } = checkPicture(raw({ updates: [{ date: '2026-12-01', text: '<Photo src="/photos/x/y/01-a.jpg" />' }] }), ctx);
  assert.equal(problems.length, 1);
  assert.match(problems[0].message, /plain text/);
});

test('checkPicture reports Markdown that would break the build', () => {
  assert.ok(checkPicture(raw({ body: 'a {code} b' }), ctx).problems.length > 0);
});

test('checkPicture validates fields', () => {
  const bad = (over: Record<string, unknown>) => assert.throws(() => checkPicture(raw(over), ctx), PictureError, JSON.stringify(over).slice(0, 80));
  bad({ tags: ['not-a-tag'] });
  bad({ trip: 'nowhere' });
  bad({ date: '2026-13-01' });
  bad({ date: '2026-02-30' });
  bad({ authors: [] });
  bad({ authors: ['carl'] });
  bad({ title: '  ' });
  bad({ photos: [] });
  bad({ photos: Array.from({ length: 61 }, (_, i) => photo(i + 1)) });
  bad({ photos: [{ ...photo(1), src: '/photos/pictures/other/01-a.jpg' }] });
  bad({ photos: [{ ...photo(1), src: `${photoPrefix(SLUG)}1-a.jpg` }] });
  bad({ photos: [{ ...photo(1), src: `${photoPrefix(SLUG)}01-A.JPG` }] });
  bad({ photos: [{ ...photo(1), w: 4001 }] });
  bad({ photos: [{ ...photo(1), h: 1.5 }] });
  bad({ photos: [photo(1), photo(1)] });
  bad({ photos: [{ ...photo(1), caption: 'x'.repeat(301) }] });
  bad({ updates: [{ date: 'tomorrow', text: 'hi' }] });
  bad({ updates: [{ date: '2026-12-01', text: '' }] });
  bad({ body: 5 });
  assert.equal(checkPicture(raw({ photos: Array.from({ length: 60 }, (_, i) => photo(i + 1)) }), ctx).meta.photos.length, 60);
});

test('checkPicture puts tags in vocabulary order and sorts updates oldest first', () => {
  const [a, b] = [TAGS[0], TAGS[3]];
  const { meta: m } = checkPicture(raw({
    tags: [b, a, a],
    updates: [{ date: '2026-12-05', text: 'later' }, { date: '2026-11-20', text: 'earlier' }],
  }), ctx);
  assert.deepEqual(m.tags, [a, b]);
  assert.deepEqual(m.updates.map((u) => u.text), ['earlier', 'later']);
});

test('nextPhotoNumber skips numbers already on disk', () => {
  const photos = [photo(1, 'a'), photo(2, 'b')];
  assert.equal(nextPhotoNumber(photos, ['01-a.jpg', '02-b.jpg', '03-c.jpg']), 4);
  assert.equal(nextPhotoNumber([], []), 1);
  assert.equal(nextPhotoNumber(photos, []), 3);
});

/** Stands in for receipt.ts: "signed:" and the store's token is a good receipt. */
const signed = (token: string) => `signed:${token}`;
const openPhoto = (r: unknown) => (typeof r === 'string' && r.startsWith('signed:') ? r.slice(7) : null);
const staged = { src: `${photoPrefix(SLUG)}01-x.jpg`, token: signed(TOKEN) };
const edit = (over: Record<string, unknown> = {}) => ({
  slug: SLUG, meta: meta({ photos: [photo(1, 'x')] }), body: 'Hello.', current: null, version: null, staged: [staged], openPhoto, ...over,
}) as Parameters<typeof pictureEdits>[0];

test('pictureEdits: a new picture', () => {
  const out = pictureEdits(edit());
  assert.ok(!('conflict' in out));
  if ('conflict' in out) return;
  assert.deepEqual(out.edits, [
    { path: picturePath(SLUG), text: pictureText(meta({ photos: [photo(1, 'x')] }), 'Hello.'), baseVersion: null },
    { path: `assets/photos/pictures/${SLUG}/01-x.jpg`, staged: TOKEN, baseVersion: null },
  ]);
  assert.equal(out.message, 'New picture the-flower-wall: “The flower wall” (+1 photo)');
});

test('pictureEdits: a changed version is a conflict', () => {
  assert.deepEqual(pictureEdits(edit({ current: { text: 'old', version: 'v2' }, version: 'v1' })), { conflict: true });
});

test('pictureEdits drops uploads that are not in the picture', () => {
  const out = pictureEdits(edit({ staged: [staged, { src: `${photoPrefix(SLUG)}02-gone.jpg`, token: signed('b'.repeat(40)) }] }));
  assert.ok(!('conflict' in out));
  if ('conflict' in out) return;
  assert.equal(out.edits.length, 2);
});

test('pictureEdits: an unchanged save has no edits', () => {
  const m = meta({ photos: [photo(1, 'x')] });
  const out = pictureEdits(edit({ current: { text: pictureText(m, 'Hello.'), version: 'v1' }, version: 'v1', staged: [] }));
  assert.deepEqual(out, { edits: [], message: 'Edit picture the-flower-wall: “The flower wall”' });
});

test('pictureEdits: an edit that adds photos', () => {
  const m = meta({ photos: [photo(1, 'x'), photo(2, 'y'), photo(3, 'z')] });
  const out = pictureEdits(edit({
    meta: m, current: { text: 'old', version: 'v1' }, version: 'v1',
    staged: [{ src: m.photos[1].src, token: signed(TOKEN) }, { src: m.photos[2].src, token: signed('c'.repeat(40)) }],
  }));
  assert.ok(!('conflict' in out));
  if ('conflict' in out) return;
  assert.equal(out.message, 'Edit picture the-flower-wall: “The flower wall” (+2 photos)');
  assert.deepEqual(out.edits[0], { path: picturePath(SLUG), text: pictureText(m, 'Hello.'), baseVersion: 'v1' });
  assert.equal(out.edits.length, 3);
});

test('pictureEdits: only new photos, text unchanged', () => {
  const m = meta({ photos: [photo(1, 'x')] });
  const out = pictureEdits(edit({ current: { text: pictureText(m, 'Hello.'), version: 'v1' }, version: 'v1' }));
  assert.ok(!('conflict' in out));
  if ('conflict' in out) return;
  assert.deepEqual(out.edits.map((e) => e.path), [`assets/photos/pictures/${SLUG}/01-x.jpg`]);
});

test('pictureEdits refuses a photograph without a good receipt, the store’s own token among them', () => {
  for (const token of ['nope', TOKEN, '']) {
    assert.throws(() => pictureEdits(edit({ staged: [{ ...staged, token }] })), (e) => e instanceof PictureError && /01-x\.jpg has expired/.test(e.message));
  }
});

test('checkPicture refuses the slug new', () => {
  assert.throws(() => checkPicture(raw(), { ...ctx, slug: 'new' }), PictureError);
});

test('checkPicture refuses a draft that is not a boolean', () => {
  assert.throws(() => checkPicture({ ...raw(), draft: 'false' }, ctx), PictureError);
  assert.throws(() => checkPicture({ ...raw(), draft: 1 }, ctx), PictureError);
  assert.equal(checkPicture({ ...raw(), draft: undefined }, ctx).meta.draft, false);
  assert.equal(checkPicture({ ...raw(), draft: true }, ctx).meta.draft, true);
});

// ---- videos ----

const hash = (c: string) => c.repeat(40);
const saved = {
  src: `/video/pictures/${SLUG}/01-x.mp4`, clip: `/photos/pictures/${SLUG}/01-x-clip.mp4`, secs: 12.3, bytes: 4_000_000, parts: 2, sound: true,
};
/** What each pretend receipt says; anything else isn't ours. */
const receipts: Record<string, Receipt> = {
  clip: { kind: 'clip', token: hash('1'), bytes: 90_000 },
  first: { kind: 'first', token: hash('2'), bytes: PART_BYTES, total: PART_BYTES + 1000, w: 1280, h: 720, secs: 12.3456, sound: true },
  rest: { kind: 'rest', token: hash('3'), bytes: 1000 },
  only: { kind: 'first', token: hash('4'), bytes: 700, total: 700, w: 720, h: 1280, secs: 0.01, sound: false },
};
const open = (r: unknown) => receipts[String(r)] ?? null;
const settle = (over: Partial<Parameters<typeof settleVideos>[0]> = {}) => settleVideos({
  photos: [photo(1, 'x')], sent: [{ video: { clip: 'clip', parts: ['first', 'rest'] } }], was: [], staged: [staged], open, ...over,
});
const none = { added: [], removed: [], videosAdded: 0, videosRemoved: 0 };

test('a picture with a video reads back exactly as written', () => {
  const m = meta({ photos: [photo(2, 'plain'), { ...photo(1, 'x'), video: saved }] });
  const text = pictureText(m, 'Hello.');
  assert.deepEqual(readPicture(text).meta, m);
  assert.equal(pictureText(readPicture(text).meta, 'Hello.'), text);
  const head = yaml.load(text.slice(4, text.indexOf('\n---', 3))) as { photos: unknown };
  assert.deepEqual(head.photos, m.photos);
});

test('checkPicture takes nothing about a video from the page', () => {
  const { meta: m } = checkPicture(raw({ photos: [{ ...photo(1, 'x'), video: saved }] }), ctx);
  assert.deepEqual(m.photos, [photo(1, 'x')]);
});

test('a new video is written from its receipts alone', () => {
  const out = settle({ sent: [{ video: { clip: 'clip', parts: ['first', 'rest'], ...{ secs: 999, src: '/video/elsewhere.mp4' } } }] });
  assert.deepEqual(out.photos, [{ ...photo(1, 'x'), video: { ...saved, bytes: PART_BYTES + 1000 } }]);
  assert.deepEqual(out.files, {
    added: [
      { path: `assets/photos/pictures/${SLUG}/01-x-clip.mp4`, token: hash('1') },
      { path: `assets/video/pictures/${SLUG}/01-x.mp4.p01`, token: hash('2') },
      { path: `assets/video/pictures/${SLUG}/01-x.mp4.p02`, token: hash('3') },
    ],
    removed: [], videosAdded: 1, videosRemoved: 0,
  });
  const tiny = settle({ sent: [{ video: { clip: 'clip', parts: ['only'] } }] }).photos[0].video!;
  assert.deepEqual([tiny.secs, tiny.parts, tiny.bytes, tiny.sound], [0.1, 1, 700, false]);
});

test('a video whose receipts don’t add up is refused', () => {
  const bad = (video: unknown, over = {}) => assert.throws(() => settle({ sent: [{ video }], ...over }), PictureError, JSON.stringify(video));
  bad({ clip: 'forged', parts: ['first', 'rest'] });
  bad({ clip: 'clip', parts: ['first', 'forged'] });
  bad({ parts: ['first', 'rest'] });
  bad({ clip: 'clip' });
  bad({ clip: 'clip', parts: [] });
  bad({ clip: 'clip', parts: 'first' });
  bad({ clip: 'first', parts: ['first', 'rest'] });
  bad({ clip: 'rest', parts: ['first', 'rest'] });
  bad({ clip: 'clip', parts: ['rest', 'first'] });
  bad({ clip: 'clip', parts: ['clip', 'rest'] });
  bad({ clip: 'clip', parts: ['first', 'first'] });
  bad({ clip: 'clip', parts: ['first'] }); // a part short
  bad({ clip: 'clip', parts: ['first', 'rest', 'rest'] }); // one too many
  bad({ clip: 'clip', parts: ['first', ...Array(MAX_PARTS).fill('rest')] });
  bad('yes');
  bad(true);
  bad(saved); // what a saved one looks like proves nothing
  bad({ clip: 'clip', parts: ['first', 'rest'] }, { staged: [] }); // no still
  bad({ clip: 'clip', parts: ['first', 'rest'] }, { was: [photo(1, 'x')] }); // already a photo
});

test('a video already in the picture stays as the file has it, whatever the page says', () => {
  const was = [{ ...photo(1, 'x'), video: saved }];
  for (const video of [undefined, null, { clip: 'forged', parts: [] }, { ...saved, secs: 1, src: '/elsewhere' }]) {
    const out = settle({ photos: [{ ...photo(1, 'x'), caption: 'New words' }], was, staged: [], sent: [{ video }] });
    assert.deepEqual(out, { photos: [{ ...photo(1, 'x'), caption: 'New words', video: saved }], files: none });
  }
  // Moved down the list, it is still known by its address.
  const moved = settle({ photos: [photo(2, 'y'), photo(1, 'x')], was: [...was, photo(2, 'y')], staged: [], sent: [{}, {}] });
  assert.deepEqual(moved.photos.map((p) => p.video), [undefined, saved]);
  assert.deepEqual(moved.files, none);
});

test('a video taken off takes its clip and its parts with it; a photo leaves its file', () => {
  const was = [{ ...photo(1, 'x'), video: saved }, photo(2, 'y'), photo(3, 'z')];
  const out = settle({ photos: [photo(3, 'z')], sent: [{}], was, staged: [] });
  assert.deepEqual(out.files, {
    added: [], videosAdded: 0, videosRemoved: 1,
    removed: [`assets/photos/pictures/${SLUG}/01-x-clip.mp4`, `assets/video/pictures/${SLUG}/01-x.mp4.p01`, `assets/video/pictures/${SLUG}/01-x.mp4.p02`],
  });
  // A hand-edited count can't ask for a hundred removals, or for none.
  for (const [parts, want] of [[500, MAX_PARTS], ['x', MAX_PARTS], [-3, 1]] as const) {
    const odd = settle({ photos: [photo(3, 'z')], sent: [{}], was: [{ ...photo(1, 'x'), video: { ...saved, parts: parts as number } }], staged: [] });
    assert.equal(odd.files.removed.length, want + 1);
  }
});

test('pictureEdits: a video’s files go in the picture’s own commit', () => {
  const s = settle({ photos: [photo(1, 'x'), photo(4, 'w')], sent: [{ video: { clip: 'clip', parts: ['first', 'rest'] } }, {}], was: [{ ...photo(9, 'old'), video: { ...saved, parts: 1 } }] });
  const m = meta({ photos: s.photos });
  const out = pictureEdits(edit({
    meta: m, current: { text: 'old', version: 'v1' }, version: 'v1', videos: s.files,
    staged: [staged, { src: photo(4, 'w').src, token: signed(hash('5')) }],
  }));
  assert.ok(!('conflict' in out));
  if ('conflict' in out) return;
  const [photos, video] = [`assets/photos/pictures/${SLUG}`, `assets/video/pictures/${SLUG}`];
  assert.deepEqual(out.edits, [
    { path: picturePath(SLUG), text: pictureText(m, 'Hello.'), baseVersion: 'v1' },
    { path: `${photos}/01-x.jpg`, staged: TOKEN, baseVersion: null },
    { path: `${photos}/04-w.jpg`, staged: hash('5'), baseVersion: null },
    { path: `${photos}/01-x-clip.mp4`, staged: hash('1'), baseVersion: null },
    { path: `${video}/01-x.mp4.p01`, staged: hash('2'), baseVersion: null },
    { path: `${video}/01-x.mp4.p02`, staged: hash('3'), baseVersion: null },
    { path: `${photos}/09-old-clip.mp4`, remove: true, baseVersion: null },
    { path: `${video}/09-old.mp4.p01`, remove: true, baseVersion: null },
  ]);
  assert.equal(out.message, 'Edit picture the-flower-wall: “The flower wall” (+1 photo, +1 video, −1 video)');
});
