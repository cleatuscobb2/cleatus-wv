import { test } from 'node:test';
import assert from 'node:assert/strict';
import yaml from 'js-yaml';
import {
  PictureError, checkPicture, nextPhotoNumber, photoPrefix, pictureEdits, picturePath, pictureText, readPicture,
  type PictureMeta,
} from './picture.ts';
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

const staged = { src: `${photoPrefix(SLUG)}01-x.jpg`, token: TOKEN };
const edit = (over: Record<string, unknown> = {}) => ({
  slug: SLUG, meta: meta({ photos: [photo(1, 'x')] }), body: 'Hello.', current: null, version: null, staged: [staged], ...over,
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
  const out = pictureEdits(edit({ staged: [staged, { src: `${photoPrefix(SLUG)}02-gone.jpg`, token: 'b'.repeat(40) }] }));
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
    staged: [{ src: m.photos[1].src, token: TOKEN }, { src: m.photos[2].src, token: 'c'.repeat(40) }],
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

test('pictureEdits refuses a bad upload token', () => {
  assert.throws(() => pictureEdits(edit({ staged: [{ ...staged, token: 'nope' }] })), PictureError);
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
