import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextCut, tripFlights, tripMedia } from './reel-media.ts';
import { readMeta } from './frontmatter.ts';
import type { ContentStore } from './store/types.ts';

const entry = (over: { day?: number | null; date: string; title: string; draft?: boolean; place?: string }, body: string, trip = 'some-trip') => [
  '---', `title: "${over.title}"`, `trip: "${trip}"`, `day: ${over.day ?? null}`, `date: ${over.date}`, 'authors: ["andy"]', 'tags: []',
  'people: []', 'bethCried: false', `draft: ${over.draft ?? false}`,
  ...(over.place ? [`location: {"name":"${over.place}","lat":21.03,"lng":105.85}`] : []), '---', '', body, '',
].join('\n');
const picture = (trip: string, date: string, photos: unknown[], draft = false) => [
  '---', 'title: "Train street"', `date: ${date}`, 'authors: ["andy"]', 'tags: []', 'location: {"name":"Hanoi","lat":21.03,"lng":105.85}',
  `trip: "${trip}"`, `photos: ${JSON.stringify(photos)}`, 'updates: []', `draft: ${draft}`, '---', '', 'Words.', '',
].join('\n');
const photo = (src: string) => `<Photo src="${src}" caption="" />`;
const E = '/photos/some-trip';

/** A store of these files and nothing else. A folder that isn't there throws on `list`, as the laptop's does. */
function storeOf(files: Record<string, string>): ContentStore {
  const paths = Object.keys(files).sort();
  return {
    kind: 'fs',
    read: async (path) => { if (!(path in files)) throw new Error(`not found: ${path}`); return { text: files[path], version: 'v' }; },
    list: async (dir, ext) => {
      const found = paths.filter((p) => p.startsWith(`${dir}/`));
      if (!found.length) throw Object.assign(new Error('nothing there'), { code: 'ENOENT' });
      return found.filter((p) => p.endsWith(ext));
    },
    listDir: async (dir) => paths.filter((p) => p.slice(0, p.lastIndexOf('/')) === dir).map((p) => p.slice(dir.length + 1)),
    write: async () => { throw new Error('nothing here writes'); },
    stage: async () => { throw new Error('nothing here writes'); },
  } as ContentStore;
}
const ENTRIES = 'src/content/entries/some-trip';

test('entries come in the order the trip was travelled, then its pictures, then Instagram, and drafts not at all', async () => {
  const media = await tripMedia(storeOf({
    [`${ENTRIES}/c-late.mdx`]: entry({ day: 3, date: '2026-12-01', title: 'Late' }, photo(`${E}/c-late/01-c.jpg`)),
    [`${ENTRIES}/a-draft.mdx`]: entry({ day: 2, date: '2026-12-27', title: 'A draft', draft: true }, photo(`${E}/a-draft/01-a.jpg`)),
    [`${ENTRIES}/b-first.mdx`]: entry({ day: 1, date: '2026-12-26', title: 'First', place: 'Hanoi' }, `${photo(`${E}/b-first/02-b.jpg`)}\n\n${photo(`${E}/b-first/01-b.png`)}`),
    'src/content/entries/other-trip/x.mdx': entry({ date: '2026-12-26', title: 'Elsewhere' }, photo('/photos/other-trip/x/01-x.jpg'), 'other-trip'),
    'src/content/entries/some-trip-two/x.mdx': entry({ date: '2026-12-26', title: 'Elsewhere' }, photo('/photos/some-trip-two/x/01-x.jpg'), 'some-trip-two'),
    'src/content/pictures/train.mdx': picture('some-trip', '2026-12-28', [{ src: '/photos/pictures/train/01-t.jpg', w: 4, h: 3, caption: '' }]),
    'src/content/pictures/not-yet.mdx': picture('some-trip', '2026-12-28', [{ src: '/photos/pictures/not-yet/01-t.jpg', w: 4, h: 3, caption: '' }], true),
    'src/content/pictures/not-ours.mdx': picture('other-trip', '2026-12-28', [{ src: '/photos/pictures/not-ours/01-t.jpg', w: 4, h: 3, caption: '' }]),
    'src/content/instagram/posts.json': JSON.stringify([
      { id: '2', trip: 'some-trip', date: '2026-12-30', place: 'Hue', media: [{ src: '/instagram/2.jpg', thumb: '/instagram/2t.jpg' }] },
      { id: '1', trip: 'some-trip', date: '2026-12-29', media: [{ src: '/instagram/1.mp4', video: true, poster: '/instagram/1.jpg' }] },
      { id: '3', trip: 'other-trip', date: '2026-12-29', media: [{ src: '/instagram/3.jpg' }] },
    ]),
  }), 'some-trip');
  assert.deepEqual(media, [
    { src: `${E}/b-first/02-b.jpg`, from: 'b-first', title: 'First', day: '2026-12-26', place: 'Hanoi' },
    { src: `${E}/b-first/01-b.png`, from: 'b-first', title: 'First', day: '2026-12-26', place: 'Hanoi' },
    { src: `${E}/c-late/01-c.jpg`, from: 'c-late', title: 'Late', day: '2026-12-01', place: '' },
    { src: '/photos/pictures/train/01-t.jpg', from: 'pictures', title: 'Train street', day: '2026-12-28', place: 'Hanoi' },
    { src: '/instagram/1.jpg', video: '/instagram/1.mp4', from: 'instagram', title: 'Instagram', day: '2026-12-29', place: '' },
    { src: '/instagram/2.jpg', from: 'instagram', title: 'Instagram', day: '2026-12-30', place: 'Hue' },
  ]);
  assert.doesNotMatch(JSON.stringify(media), /"lat"|"lng"|21\.03/);
});

test('an entry’s own video is one only while its parts are there', async () => {
  const text = entry({ date: '2026-12-26', title: 'A day' }, `<Video src="${E}/a/01-boats.jpg" caption="" />\n\n<Video src="${E}/a/02-gone.jpg" caption="" />\n\n${photo(`${E}/a/03-still.jpg`)}`);
  const media = await tripMedia(storeOf({ [`${ENTRIES}/a.mdx`]: text, 'assets/video/some-trip/a/01-boats.mp4.p01': '', 'assets/video/some-trip/a/02-gone.mp4.p02': '' }), 'some-trip');
  assert.deepEqual(media.map((m) => [m.src, m.video]), [
    [`${E}/a/01-boats.jpg`, '/video/some-trip/a/01-boats.mp4'], [`${E}/a/02-gone.jpg`, undefined], [`${E}/a/03-still.jpg`, undefined],
  ]);
  assert.ok(!('video' in media[1]));
});

test('what most browsers can’t draw is left out, and pairs and strips are not', async () => {
  const text = entry({ date: '2026-12-26', title: 'A day' }, [
    photo(`${E}/a/01-a.HEIC`), `<PhotoPair left="${E}/a/02-b.jpg" right="${E}/a/03-c.heic" />`, `<PhotoStrip photos={["${E}/a/04-d.JPG", "${E}/a/05-e.webp"]} />`,
  ].join('\n\n'));
  const media = await tripMedia(storeOf({ [`${ENTRIES}/a.mdx`]: text }), 'some-trip');
  assert.deepEqual(media.map((m) => m.src), [`${E}/a/02-b.jpg`, `${E}/a/04-d.JPG`, `${E}/a/05-e.webp`]);
});

test('a photograph used twice comes once, where it first was; a video anywhere is a video', async () => {
  const src = '/photos/pictures/train/01-t.jpg';
  const video = { src: '/video/pictures/train/01-t.mp4', clip: '/photos/pictures/train/01-t-clip.mp4', secs: 9, bytes: 900, parts: 1, sound: false };
  const media = await tripMedia(storeOf({
    [`${ENTRIES}/a.mdx`]: entry({ date: '2026-12-26', title: 'A day' }, `${photo(src)}\n\n${photo(src)}`),
    'src/content/pictures/train.mdx': picture('some-trip', '2026-12-28', [{ src, w: 4, h: 3, caption: '', video }]),
    'assets/video/pictures/train/01-t.mp4.p01': '',
  }), 'some-trip');
  assert.deepEqual(media, [{ src, video: video.src, from: 'a', title: 'A day', day: '2026-12-26', place: '' }]);
});

test('a post shown on an entry’s page comes with that entry, and with Instagram’s when the entry is gone', async () => {
  const post = (id: string, on: string) => ({ id, trip: 'some-trip', entry: on, date: '2026-12-26', place: '', media: [{ src: `/instagram/${id}.jpg` }] });
  const media = await tripMedia(storeOf({
    [`${ENTRIES}/a.mdx`]: entry({ day: 1, date: '2026-12-26', title: 'A' }, photo(`${E}/a/01-a.jpg`)),
    [`${ENTRIES}/b.mdx`]: entry({ day: 2, date: '2026-12-27', title: 'B' }, photo(`${E}/b/01-b.jpg`)),
    'src/content/instagram/posts.json': JSON.stringify([post('1', 'a'), post('2', 'long-gone')]),
  }), 'some-trip');
  assert.deepEqual(media.map((m) => [m.src, m.from, m.title]), [
    [`${E}/a/01-a.jpg`, 'a', 'A'], ['/instagram/1.jpg', 'a', 'A'], [`${E}/b/01-b.jpg`, 'b', 'B'], ['/instagram/2.jpg', 'instagram', 'Instagram'],
  ]);
});

test('a file that can’t be made out is passed over; a store that can’t be read is not taken for an empty one', async () => {
  const files = {
    [`${ENTRIES}/a.mdx`]: entry({ date: '2026-12-26', title: 'A day' }, photo(`${E}/a/01-a.jpg`)), [`${ENTRIES}/b.mdx`]: 'not an entry',
    'src/content/pictures/bad.mdx': 'trip: "some-trip"', 'src/content/instagram/posts.json': '{ half a fi',
  };
  assert.equal((await tripMedia(storeOf(files), 'some-trip')).length, 1);
  assert.deepEqual(await tripMedia(storeOf({}), 'some-trip'), []);
  const down = { ...storeOf(files), list: async () => { throw new Error('GitHub is down'); } } as ContentStore;
  await assert.rejects(tripMedia(down, 'some-trip'), /down/);
});

test('each save takes the number after the highest there has been', () => {
  assert.equal(nextCut([]), 1);
  assert.equal(nextCut(['01-tall.jpg', '01-wide.jpg', '03-tall.jpg']), 4);
  assert.equal(nextCut(['09-tall.mp4.p01', '10-wide.mp4.p02', 'notes.txt', '99999-x']), 11);
  assert.equal(nextCut(['99-tall.jpg']), 100);
});

test('a draft is one however it was written by hand, as the site’s build reads it', () => {
  const says = (line: string) => readMeta(entry({ date: '2026-12-27', title: 'One' }, 'Words.').replace('draft: false', line)).draft;
  for (const yes of ['draft: true', 'draft: True', 'draft: TRUE', 'draft: true # not yet']) assert.equal(says(yes), true, yes);
  for (const no of ['draft: false', 'draft: false # was true', '']) assert.equal(says(no), false, no);
});

test('a trip’s flights are those written down rightly whose video is there', async () => {
  const part = { x: 0, y: 0.1, w: 1, h: 0.8 };
  const good = { video: '/video/flights/some-trip/01.mp4', from: `${E}/a/01-a.jpg`, fromPart: part, to: `${E}/b/01-b.jpg`, toPart: part };
  const read = (list: unknown, parts = ['01']) => tripFlights(storeOf({
    'src/content/flights/some-trip.json': typeof list === 'string' ? list : JSON.stringify(list),
    ...Object.fromEntries(parts.map((n) => [`assets/video/flights/some-trip/${n}.mp4.p01`, ''])),
  }), 'some-trip');
  assert.deepEqual(await read([{ ...good, extra: 1, fromPart: { ...part, z: 1 } }]), [good]);
  assert.deepEqual(await read([good, { ...good, video: '/video/flights/some-trip/02.mp4' }]), [good], 'one whose video has gone');
  for (const bad of [null, {}, { ...good, video: '/video/flights/other-trip/01.mp4' }, { ...good, video: 'https://example.com/01.mp4' }, { ...good, from: 1 },
    { ...good, toPart: undefined }, { ...good, toPart: { ...part, w: 0 } }, { ...good, toPart: { ...part, x: '0' } }, { ...good, toPart: { ...part, h: 2 } }]) assert.deepEqual(await read([bad]), [], JSON.stringify(bad));
  assert.deepEqual(await read('{'), []);
  assert.deepEqual(await read({}), []);
  assert.deepEqual(await tripFlights(storeOf({}), 'some-trip'), [], 'most trips have none');
});
