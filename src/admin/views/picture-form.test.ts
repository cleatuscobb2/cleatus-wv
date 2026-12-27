import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  FLASH, MAX_PHOTOS, MAX_UPDATES, STORY_UNCHECKED, TAKEN_NOTE, UPDATE_UNCHECKED,
  blocker, checkedOf, cleanSlug, countriesFor, dayOf, edit, firstSnapshot, flashValue, focusAfter, gpsPhoto, listChanges, offMap, photoName, pictureNow,
  placeAtStart, previewBody, problemCount, readFlash, refusedNote, roomFor, saveBody, savedNote, savedPosition, savedSnapshot,
  shareProblems, slugMessage, slugProblem, slugify, snapshot, stagedOf, start, statusText, story, titleOf, today, uniqueSlug, updateText,
  type Act, type Editor, type PictureData,
} from './picture-form.ts';
import { PICTURE_SLUG } from '../picture.ts';

const TAGS = ['trekking', 'food', 'city'];
// Hanoi: nowhere near anybody's home.
const HANOI = { lat: 21.0285, lng: 105.8542 };

const data = (over: Partial<PictureData> = {}, meta: Partial<PictureData['meta']> = {}): PictureData => ({
  hosted: false, isNew: false, slug: 'old-quarter', version: 'v1', slugPattern: PICTURE_SLUG.source, taken: [],
  nextNumber: 3, noComponents: 'Pictures take plain text — add photos and video with Add photos or video',
  meta: {
    title: 'The Old Quarter', date: '2024-02-02', authors: ['beth'], tags: ['food'], location: { name: 'Hanoi', ...HANOI }, trip: 'vietnam',
    photos: [
      { src: '/photos/pictures/old-quarter/01-street.jpg', w: 2500, h: 1667, caption: 'Noodles at dawn' },
      { src: '/photos/pictures/old-quarter/02-lake.jpg', w: 1667, h: 2500, caption: '' },
    ],
    updates: [{ date: '2024-03-01', text: 'We went back.' }],
    draft: false, ...meta,
  },
  body: 'A street of noodles.\n',
  problems: { story: [], updates: [[]] },
  tripCountries: { vietnam: ['VN'] },
  ...over,
});
const fresh = (over: Partial<PictureData> = {}): PictureData => data({
  isNew: true, slug: '', version: null, nextNumber: 1, body: '', problems: { story: [], updates: [] }, taken: ['old-quarter'], ...over,
}, { title: '', date: '2026-12-25', authors: ['andy'], tags: [], location: null, trip: null, photos: [], updates: [] });

const run = (s: Editor, ...acts: Act[]) => acts.reduce(edit, s);
const upload = (file: string, more: Partial<Extract<Act, { do: 'uploaded' }>> = {}): Act =>
  ({ do: 'uploaded', file, w: 2000, h: 1500, url: `blob:${file}`, token: `tok-${file}`, day: null, ...more });
const place = (s: Editor) => ({ pos: true, name: 'Hanoi' });

/* ---- the map ---- */

test('the globe choice is kept from the file, sent with the save, and counts as a change', () => {
  const here = { name: 'Hanoi', ...HANOI };
  const off = start(data(), TAGS);
  assert.ok(!('onGlobe' in pictureNow(off, here)));
  const on = edit(off, { do: 'onGlobe', on: true });
  assert.equal(saveBody(on, pictureNow(on, here), null, 'v1').picture.onGlobe, true);
  assert.notEqual(snapshot(pictureNow(on, here)), snapshot(pictureNow(off, here)));
  const saved = start(data({}, { onGlobe: true }), TAGS);
  assert.equal(pictureNow(saved, here).onGlobe, true);
  assert.equal(snapshot(pictureNow(edit(saved, { do: 'onGlobe', on: false }), here)), snapshot(pictureNow(off, here)));
});

test('a save says so when the picture named a place but is not on the map', () => {
  const s = start(data(), TAGS);
  assert.equal(offMap(pictureNow(s, { name: 'Hanoi, Vietnam' })), true);
  assert.equal(offMap(pictureNow(s, { name: 'Hanoi', ...HANOI })), false);
  assert.equal(offMap(pictureNow(s, null)), false); // no place at all is a choice: taken at home
  assert.equal(offMap(pictureNow(edit(s, { do: 'onGlobe', on: true }), null)), true);
  assert.match(savedNote('abc1234', false, true, true), /^Published as abc1234\..*isn’t on the map.*Find on map/);
  assert.ok(!savedNote('abc1234', false, true).includes('on the map'));
  assert.ok(!savedNote('abc1234', true, true, true).includes('on the map')); // a draft is nowhere on the site yet
});

/* ---- starting ---- */

test('the form starts from the file, and nothing has changed', () => {
  const s = start(data(), TAGS);
  assert.equal(s.title, 'The Old Quarter');
  assert.equal(s.slug, 'old-quarter');
  assert.deepEqual(s.photos.map((p) => [p.key, p.name, p.url, p.token]), [
    [0, '01-street.jpg', '/photos/pictures/old-quarter/01-street.jpg', undefined],
    [1, '02-lake.jpg', '/photos/pictures/old-quarter/02-lake.jpg', undefined],
  ]);
  assert.deepEqual(s.updates, [{ id: 1, date: '2024-03-01', text: 'We went back.', problems: [], failed: false }]);
  assert.equal(s.dateFromPhoto, false);
  assert.equal(blocker(s, place(s)), null);
  assert.deepEqual(pictureNow(s, { name: 'Hanoi', ...HANOI }), {
    title: 'The Old Quarter', date: '2024-02-02', authors: ['beth'], tags: ['food'],
    location: { name: 'Hanoi', ...HANOI }, trip: 'vietnam',
    photos: [
      { src: '/photos/pictures/old-quarter/01-street.jpg', w: 2500, h: 1667, caption: 'Noodles at dawn' },
      { src: '/photos/pictures/old-quarter/02-lake.jpg', w: 1667, h: 2500, caption: '' },
    ],
    updates: [{ date: '2024-03-01', text: 'We went back.' }],
    draft: false, body: 'A street of noodles.\n',
  });
});

test('what a save sends keeps the order of its keys', () => {
  const s = start(data(), TAGS);
  assert.deepEqual(Object.keys(pictureNow(s, null)), ['title', 'date', 'authors', 'tags', 'location', 'trip', 'photos', 'updates', 'draft', 'body']);
  assert.deepEqual(Object.keys(saveBody(s, pictureNow(s, null), null, 'v1')), ['slug', 'isNew', 'version', 'staged', 'picture']);
});

test('ticks are kept in the order the boxes are drawn in, whatever the file or the finger did', () => {
  const s = start(data({}, { authors: ['beth', 'andy'], tags: ['city', 'trekking', 'not-a-tag'] }), TAGS);
  assert.deepEqual(s.authors, ['andy', 'beth']);
  assert.deepEqual(s.tags, ['trekking', 'city']);
  const t = run(s, { do: 'tag', id: 'food', on: true }, { do: 'author', id: 'andy', on: false }, { do: 'tag', id: 'trekking', on: false });
  assert.deepEqual(t.tags, ['food', 'city']);
  assert.deepEqual(t.authors, ['beth']);
  const back = run(t, { do: 'tag', id: 'food', on: false }, { do: 'tag', id: 'trekking', on: true }, { do: 'author', id: 'andy', on: true });
  assert.equal(snapshot(pictureNow(back, null)), snapshot(pictureNow(s, null)));
});

test('a value starts as its box would hold it: no line ends in a one-line box, plain ones in a text box, no day that never was', () => {
  const s = start(data({ body: 'one\r\ntwo\rthree\n' }, {
    title: 'Two\nlines', date: '2024-02-31',
    photos: [{ src: '/photos/pictures/old-quarter/01-a.jpg', w: 10, h: 10, caption: 'a\r\nb' }],
    updates: [{ date: '2023-02-29', text: 'x\r\ny' }, { date: '2024-02-29', text: 'leap' }],
  }), TAGS);
  assert.equal(s.title, 'Twolines');
  assert.equal(s.body, 'one\ntwo\nthree\n');
  assert.equal(s.date, '');
  assert.equal(s.photos[0].caption, 'ab');
  assert.deepEqual(s.updates.map((u) => [u.date, u.text]), [['', 'x\ny'], ['2024-02-29', 'leap']]);
  assert.equal(blocker(s, place(s)), 'Give it a date.');
});

test('a trip that is no longer one starts as "None", as the list would show it', () => {
  assert.equal(start(data(), TAGS).trip, 'vietnam');
  const gone = start(data({}, { trip: 'gone' }), TAGS);
  assert.equal(gone.trip, '');
  assert.equal(pictureNow(gone, null).trip, null);
  assert.equal(start(data({}, { trip: null }), TAGS).trip, '');
  // Opening such a picture is not, by itself, a change.
  assert.equal(firstSnapshot(data({}, { trip: 'gone' }), TAGS), snapshot(pictureNow(gone, { name: 'Hanoi', ...HANOI })));
});

test('the position the file came with, only when it has both numbers', () => {
  assert.deepEqual(savedPosition({ name: 'Hanoi', ...HANOI }), HANOI);
  assert.equal(savedPosition({ name: 'Hanoi' }), null);
  assert.equal(savedPosition({ name: 'Hanoi', lat: 21.0285 }), null);
  assert.equal(savedPosition(null), null);
});

test('the place the page starts from is what the Where block will hand over before anything is touched', () => {
  assert.deepEqual(placeAtStart({ name: ' Hanoi ', ...HANOI }), { name: 'Hanoi', ...HANOI });
  assert.deepEqual(Object.keys(placeAtStart({ lng: 105.8542, lat: 21.0285, name: 'Hanoi' })!), ['name', 'lat', 'lng']);
  assert.deepEqual(placeAtStart({ name: 'Hanoi', lat: 21.0285 }), { name: 'Hanoi' });
  // A position with no name is not a place.
  assert.equal(placeAtStart({ name: '  ', ...HANOI }), null);
  assert.equal(placeAtStart(null), null);
});

test('a page just opened has no unsaved changes, and a new picture starts from the browser\'s own today', () => {
  const s = start(data(), TAGS);
  assert.equal(firstSnapshot(data(), TAGS), snapshot(pictureNow(s, { name: 'Hanoi', ...HANOI })));
  // A saved picture keeps its date whatever day it is here.
  assert.equal(firstSnapshot(data(), TAGS, '2026-12-24'), firstSnapshot(data(), TAGS));
  const blank = edit(start(fresh(), TAGS), { do: 'today', value: '2026-12-24' });
  assert.equal(firstSnapshot(fresh(), TAGS, '2026-12-24'), snapshot(pictureNow(blank, null)));
  assert.notEqual(firstSnapshot(fresh(), TAGS), snapshot(pictureNow(blank, null)));
  // Anything typed before the page's script arrived is a change.
  assert.notEqual(firstSnapshot(data(), TAGS), snapshot(pictureNow(edit(s, { do: 'title', value: 'Typed early' }), { name: 'Hanoi', ...HANOI })));
});

/* ---- days ---- */

test('a day is the local one, and a camera clock that was never set gives none', () => {
  const lateEvening = new Date(2026, 11, 24, 23, 30).getTime();
  assert.equal(today(lateEvening), '2026-12-24');
  assert.equal(dayOf(new Date(2024, 1, 2, 0, 5).getTime(), lateEvening), '2024-02-02');
  assert.equal(dayOf(null, lateEvening), null);
  assert.equal(dayOf(NaN, lateEvening), null);
  assert.equal(dayOf(new Date(1899, 10, 30).getTime(), lateEvening), null);
  // More than a day ahead of now: a clock set wrong.
  assert.equal(dayOf(lateEvening + 3 * 86_400_000, lateEvening), null);
  assert.equal(dayOf(lateEvening + 3_600_000, lateEvening), '2026-12-25');
});

/* ---- the web address ---- */

test('a web address is made from the title', () => {
  assert.equal(titleOf('  Hồ   Hoàn Kiếm\tat dawn '), 'Hồ Hoàn Kiếm at dawn');
  assert.equal(slugify('Hồ Hoàn Kiếm at dawn!'), 'ho-hoan-kiem-at-dawn');
  assert.equal(slugify('  -- “Quotes” & things -- '), 'quotes-things');
  assert.equal(slugify('???'), '');
  assert.equal(slugify(`${'a'.repeat(79)} b`), 'a'.repeat(79));
  assert.equal(slugify('x'.repeat(200)).length, 80);
});

test('a made address avoids the ones in use and the New picture page', () => {
  assert.equal(uniqueSlug('', ['a']), '');
  assert.equal(uniqueSlug('lake', []), 'lake');
  assert.equal(uniqueSlug('lake', ['lake']), 'lake-2');
  assert.equal(uniqueSlug('lake', ['lake', 'lake-2']), 'lake-3');
  assert.equal(uniqueSlug('new', []), 'new-2');
  const long = 'a'.repeat(80);
  assert.equal(uniqueSlug(long, [long]), `${'a'.repeat(78)}-2`);
  assert.equal(uniqueSlug(`${'a'.repeat(77)}-b`, [`${'a'.repeat(77)}-b`]), `${'a'.repeat(77)}-2`);
});

test('on a new picture the address follows the title until one is typed, and again once it is cleared', () => {
  let s = start(fresh(), TAGS);
  assert.equal(s.slug, '');
  s = edit(s, { do: 'title', value: 'Old Quarter' });
  assert.equal(s.slug, 'old-quarter-2'); // 'old-quarter' is taken
  s = edit(s, { do: 'slug', value: 'Noodle Street!' });
  assert.equal(s.slug, 'noodlestreet');
  assert.equal(s.slugTouched, true);
  s = edit(s, { do: 'title', value: 'Something else' });
  assert.equal(s.slug, 'noodlestreet');
  s = edit(s, { do: 'slug', value: '' });
  assert.equal(s.slugTouched, false);
  s = edit(s, { do: 'title', value: 'Lake at dawn' });
  assert.equal(s.slug, 'lake-at-dawn');
  assert.equal(cleanSlug('Ab-C d_9'), 'ab-cd9');
});

test('a saved picture keeps its address whatever happens to the title', () => {
  const s = run(start(data(), TAGS), { do: 'title', value: 'A new name' }, { do: 'slug', value: 'elsewhere' });
  assert.equal(s.slug, 'old-quarter');
  assert.equal(slugProblem(s), null);
  assert.equal(slugMessage(s), '');
});

test('what is wrong with a web address, in the page\'s own words', () => {
  const at = (slug: string, taken: string[] = []) => slugProblem({ ...start(fresh({ taken }), TAGS), slug });
  assert.equal(at(''), 'Give it a web address — letters a–z, numbers and hyphens');
  assert.equal(at('two--hyphens'), 'The web address can only use a–z, 0–9 and single hyphens.');
  assert.equal(at('-lead'), 'The web address can only use a–z, 0–9 and single hyphens.');
  assert.equal(at('a'.repeat(81)), 'The web address can only use a–z, 0–9 and single hyphens.');
  assert.equal(at('new'), 'That web address is the New picture page’s — choose another.');
  assert.equal(at('lake', ['lake']), 'A picture already has that web address.');
  assert.equal(at('lake'), null);
});

test('nothing is said under the address box until there is a title or a typed address', () => {
  let s = start(fresh(), TAGS);
  assert.equal(slugMessage(s), '');
  s = edit(s, { do: 'slug', value: 'new' });
  assert.equal(slugMessage(s), 'That web address is the New picture page’s — choose another.');
  s = run(start(fresh(), TAGS), { do: 'title', value: '???' });
  assert.equal(s.slug, '');
  assert.equal(slugMessage(s), 'Give it a web address — letters a–z, numbers and hyphens');
  s = run(start(fresh(), TAGS), { do: 'title', value: 'Lake' });
  assert.equal(slugMessage(s), '');
});

test('an address the server said is taken stops the save and is avoided from then on', () => {
  let s = run(start(fresh({ taken: [] }), TAGS), { do: 'title', value: 'Lake' }, { do: 'taken', slug: 'lake' });
  assert.equal(s.slug, 'lake');
  assert.equal(slugProblem(s), 'A picture already has that web address.');
  s = edit(s, { do: 'title', value: 'Lake ' });
  assert.equal(s.slug, 'lake-2');
});

/* ---- dates ---- */

test('a new picture takes the browser\'s today, which is not a typed date', () => {
  let s = edit(start(fresh(), TAGS), { do: 'today', value: '2026-12-24' });
  assert.equal(s.date, '2026-12-24');
  assert.equal(s.dateTouched, false);
  s = edit(s, { do: 'date', value: '2026-12-20' });
  assert.equal(s.dateTouched, true);
  // A saved picture keeps the date it has.
  assert.equal(edit(start(data(), TAGS), { do: 'today', value: '2026-12-24' }).date, '2024-02-02');
});

test('the first photo added to a new picture sets the date, once, and only from its own record', () => {
  const base = edit(start(fresh(), TAGS), { do: 'today', value: '2026-12-24' });
  const dated = run(base, upload('a.jpg', { day: '2024-02-02' }), upload('b.jpg', { day: '2024-02-05' }));
  assert.equal(dated.date, '2024-02-02');
  // No date in the first photo: it stays today, and the second doesn't get a turn.
  const undated = run(base, upload('a.jpg'), upload('b.jpg', { day: '2024-02-05' }));
  assert.equal(undated.date, '2026-12-24');
  // A date someone typed is theirs.
  const typed = run(base, { do: 'date', value: '2020-01-01' }, upload('a.jpg', { day: '2024-02-02' }));
  assert.equal(typed.date, '2020-01-01');
  // Never on a saved picture.
  assert.equal(edit(start(data(), TAGS), upload('a.jpg', { day: '2019-01-01' })).date, '2024-02-02');
});

/* ---- photos ---- */

test('a photo is named by the next number and its own name, and a removed photo\'s number stays used', () => {
  assert.equal(photoName(7, 'IMG_2041 (1).JPG'), '07-img-2041-1.jpg');
  assert.equal(photoName(100, '???.heic'), '100-photo.jpg');
  let s = start(data(), TAGS); // 01 and 02 listed, next is 3
  s = edit(s, upload('Lake.JPG', { gps: HANOI }));
  assert.deepEqual(s.photos.map((p) => p.name), ['01-street.jpg', '02-lake.jpg', '03-lake.jpg']);
  assert.deepEqual(s.photos[2], { key: 2, name: '03-lake.jpg', w: 2000, h: 1500, caption: '', url: 'blob:Lake.JPG', token: 'tok-Lake.JPG', gps: HANOI });
  s = run(s, { do: 'remove', index: 2 }, upload('Lake.JPG'));
  assert.deepEqual(s.photos.map((p) => p.name), ['01-street.jpg', '02-lake.jpg', '04-lake.jpg']);
  assert.equal('gps' in s.photos[2], false);
  assert.equal(new Set(s.photos.map((p) => p.key)).size, 3);
});

test('photos move and go by where they are in the list; the first is the cover', () => {
  let s = run(start(data(), TAGS), upload('c.jpg'));
  s = edit(s, { do: 'move', from: 2, to: 1 });
  assert.deepEqual(s.photos.map((p) => p.name), ['01-street.jpg', '03-c.jpg', '02-lake.jpg']);
  s = edit(s, { do: 'move', from: 1, to: 0 });
  assert.equal(s.photos[0].name, '03-c.jpg');
  assert.equal(pictureNow(s, null).photos[0].src, '/photos/pictures/old-quarter/03-c.jpg');
  // Off either end: nothing happens.
  assert.equal(edit(s, { do: 'move', from: 0, to: -1 }), s);
  assert.equal(edit(s, { do: 'move', from: 2, to: 3 }), s);
  assert.equal(edit(s, { do: 'remove', index: 9 }), s);
  s = edit(s, { do: 'remove', index: 0 });
  assert.deepEqual(s.photos.map((p) => p.name), ['01-street.jpg', '02-lake.jpg']);
});

test('a caption is kept as typed and sent tidied', () => {
  const s = edit(start(data(), TAGS), { do: 'caption', key: 1, value: '  The lake,\t at  dusk ' });
  assert.equal(s.photos[1].caption, '  The lake,\t at  dusk ');
  assert.equal(pictureNow(s, null).photos[1].caption, 'The lake, at dusk');
});

test('after a move the same button keeps the keyboard, unless it can no longer be pressed', () => {
  assert.equal(focusAfter('up', 1, 3), 'up');
  assert.equal(focusAfter('up', 0, 3), 'remove');
  assert.equal(focusAfter('down', 1, 3), 'down');
  assert.equal(focusAfter('down', 2, 3), 'remove');
  assert.equal(focusAfter('remove', 0, 1), 'remove');
});

test('only as many photos as fit are taken', () => {
  assert.deepEqual(roomFor(3, 10, 0), { take: 3, note: null });
  assert.deepEqual(roomFor(0, 10, 0), { take: 0, note: null });
  assert.deepEqual(roomFor(5, MAX_PHOTOS - 2, 0), { take: 2, note: 'Only 2 more fit — a picture holds at most 60 photos and videos.' });
  assert.deepEqual(roomFor(5, MAX_PHOTOS - 4, 3), { take: 1, note: 'Only 1 more fit — a picture holds at most 60 photos and videos.' });
  assert.deepEqual(roomFor(1, MAX_PHOTOS, 0), { take: 0, note: 'A picture holds at most 60 photos and videos.' });
  assert.deepEqual(roomFor(1, MAX_PHOTOS - 1, 1), { take: 0, note: 'A picture holds at most 60 photos and videos.' });
});

test('the photo whose position is offered is the first listed one that has one', () => {
  let s = run(start(data(), TAGS), upload('a.jpg'), upload('b.jpg', { gps: HANOI }), upload('c.jpg', { gps: { lat: 16.0544, lng: 108.2022 } }));
  assert.equal(gpsPhoto(s.photos)?.name, '04-b.jpg');
  s = edit(s, { do: 'move', from: 4, to: 3 });
  assert.equal(gpsPhoto(s.photos)?.name, '05-c.jpg');
  assert.equal(gpsPhoto(start(data(), TAGS).photos), undefined);
});

test('a position a photo carries is never part of what a save sends', () => {
  const s = run(start(fresh(), TAGS), { do: 'title', value: 'Lake' }, upload('a.jpg', { gps: HANOI }));
  const sent = JSON.stringify(saveBody(s, pictureNow(s, null), null, null));
  assert.equal(sent.includes('21.0285'), false);
  assert.equal(sent.includes('gps'), false);
  assert.equal(sent.includes('blob:'), false);
});

/* ---- videos ---- */

const film = (file: string, more: Partial<Extract<Act, { do: 'uploadedVideo' }>> = {}): Act => ({
  do: 'uploadedVideo', file, w: 1280, h: 720, url: `blob:${file}`, token: `tok-${file}`, secs: 12.1, soundLost: false,
  sent: { clip: `clip-${file}`, parts: [`p1-${file}`, `p2-${file}`] }, ...more,
});
const SAVED = {
  src: '/video/pictures/old-quarter/02-traffic.mp4', clip: '/photos/pictures/old-quarter/02-traffic-clip.mp4',
  secs: 12, bytes: 2_392_018, parts: 1, sound: true,
};
const withVideo = () => data({}, {
  photos: [
    { src: '/photos/pictures/old-quarter/01-street.jpg', w: 2500, h: 1667, caption: '' },
    { src: '/photos/pictures/old-quarter/02-traffic.jpg', w: 1280, h: 720, caption: 'Traffic', video: SAVED },
  ],
});

test('a new video is listed as its still, and the save sends its receipts on its own item', () => {
  const s = run(start(fresh(), TAGS), { do: 'title', value: 'Lake' }, upload('a.jpg'), film('IMG_7.MOV'), { do: 'caption', key: 1, value: ' Boats ' });
  assert.deepEqual(s.photos[1], {
    key: 1, name: '02-img-7.jpg', w: 1280, h: 720, caption: ' Boats ', url: 'blob:IMG_7.MOV', token: 'tok-IMG_7.MOV',
    video: { secs: 12.1 }, sent: { clip: 'clip-IMG_7.MOV', parts: ['p1-IMG_7.MOV', 'p2-IMG_7.MOV'] },
  });
  const now = pictureNow(s, null);
  const body = saveBody(s, now, null, null);
  assert.deepEqual(body.picture.photos, [
    { src: '/photos/pictures/lake/01-a.jpg', w: 2000, h: 1500, caption: '' },
    { src: '/photos/pictures/lake/02-img-7.jpg', w: 1280, h: 720, caption: 'Boats', video: { clip: 'clip-IMG_7.MOV', parts: ['p1-IMG_7.MOV', 'p2-IMG_7.MOV'] } },
  ]);
  assert.deepEqual(body.staged[1], { src: '/photos/pictures/lake/02-img-7.jpg', token: 'tok-IMG_7.MOV' });
  // Moved, it takes its receipts with it.
  const moved = edit(s, { do: 'move', from: 1, to: 0 });
  assert.deepEqual(saveBody(moved, pictureNow(moved, null), null, null).picture.photos.map((p) => 'video' in p), [true, false]);
  // The place still says where it came from.
  assert.deepEqual(saveBody(s, pictureNow(s, { name: 'Hanoi', ...HANOI }), 'found', null).picture.location, { name: 'Hanoi', ...HANOI, source: 'found' });
});

test('a saved video keeps its mark and sends nothing extra; one just saved becomes the same', () => {
  const s = edit(start(withVideo(), TAGS), { do: 'caption', key: 1, value: 'More traffic' });
  assert.deepEqual(s.photos.map((p) => p.video), [undefined, { secs: 12 }]);
  assert.deepEqual(saveBody(s, pictureNow(s, null), null, 'v1').picture.photos[1],
    { src: '/photos/pictures/old-quarter/02-traffic.jpg', w: 1280, h: 720, caption: 'More traffic' });

  const added = edit(start(data(), TAGS), film('b.mp4'));
  const sent = pictureNow(added, null);
  const after = edit(added, { do: 'saved', names: ['03-b.jpg'] });
  assert.deepEqual(after.photos[2], { key: 2, name: '03-b.jpg', w: 1280, h: 720, caption: '', url: 'blob:b.mp4', video: { secs: 12.1 } });
  assert.equal(savedSnapshot(sent), snapshot(pictureNow(after, null)));
  assert.equal(JSON.stringify(saveBody(after, pictureNow(after, null), null, 'v2')).includes('p1-b.mp4'), false);
});

test('a video offers no position, and leaves the date for the first photograph', () => {
  const s = run(start(fresh(), TAGS), { do: 'today', value: '2026-12-24' }, film('a.mp4'));
  assert.equal(gpsPhoto(s.photos), undefined);
  assert.equal(gpsPhoto([{ ...s.photos[0], gps: HANOI }]), undefined);
  assert.equal(s.date, '2026-12-24');
  assert.equal(edit(s, upload('b.jpg', { day: '2024-02-02' })).date, '2024-02-02');
});

test('a video whose sound was lost says so on its row, and the save does not carry that', () => {
  const s = run(start(fresh(), TAGS), { do: 'title', value: 'Lake' }, film('a.mp4', { soundLost: true }));
  assert.deepEqual(s.photos[0].video, { secs: 12.1, soundLost: true });
  assert.equal(JSON.stringify(saveBody(s, pictureNow(s, null), null, null)).includes('soundLost'), false);
});

test('what changed in the list is counted with videos apart from photos', () => {
  const orig = firstSnapshot(withVideo(), TAGS);
  let s = start(withVideo(), TAGS);
  assert.equal(listChanges(s, orig), '');
  s = run(s, upload('a.jpg'), upload('b.jpg'), film('c.mp4'));
  assert.equal(listChanges(s, orig), '2 new photos, 1 new video');
  s = edit(s, { do: 'remove', index: 1 });
  assert.equal(listChanges(s, orig), '2 new photos, 1 new video, 1 video removed');
  s = edit(s, { do: 'remove', index: 0 });
  assert.equal(listChanges(s, orig), '2 new photos, 1 new video, 1 photo removed, 1 video removed');
  // Added and taken off again before a save: no change.
  const none = run(start(withVideo(), TAGS), film('c.mp4'), { do: 'remove', index: 2 });
  assert.equal(listChanges(none, orig), '');
  // Saved, then removed: still known for a video.
  const added = edit(start(data(), TAGS), film('b.mp4'));
  const saved = edit(added, { do: 'saved', names: ['03-b.jpg'] });
  assert.equal(listChanges(edit(saved, { do: 'remove', index: 2 }), savedSnapshot(pictureNow(added, null))), '1 video removed');
});

/* ---- updates ---- */

test('updates are added with today\'s date, up to the limit, and go by their own id', () => {
  let s = start(data(), TAGS);
  s = edit(s, { do: 'addUpdate', today: '2026-12-24' });
  assert.deepEqual(s.updates.map((u) => [u.id, u.date, u.text]), [[1, '2024-03-01', 'We went back.'], [2, '2026-12-24', '']]);
  s = run(s, { do: 'updateText', id: 2, value: 'Still there.  \n' }, { do: 'updateDate', id: 2, value: '2025-01-01' });
  assert.deepEqual(pictureNow(s, null).updates, [{ date: '2024-03-01', text: 'We went back.' }, { date: '2025-01-01', text: 'Still there.' }]);
  s = run(s, { do: 'removeUpdate', id: 1 }, { do: 'addUpdate', today: '2026-12-24' });
  assert.deepEqual(s.updates.map((u) => u.id), [2, 3]);
  let full = start(data(), TAGS);
  for (let i = 0; i < MAX_UPDATES + 5; i++) full = edit(full, { do: 'addUpdate', today: '2026-12-24' });
  assert.equal(full.updates.length, MAX_UPDATES);
});

test('a check\'s answer goes to its own box, and one for a removed update is dropped', () => {
  const bad = [{ line: 2, message: 'Curly braces' }];
  let s = edit(start(data(), TAGS), { do: 'addUpdate', today: '2026-12-24' });
  s = run(s, { do: 'checked', key: 2, problems: bad }, { do: 'checked', key: 'story', problems: [{ line: null, message: 'x' }] });
  assert.deepEqual(s.updates.map((u) => u.problems.length), [0, 1]);
  assert.equal(problemCount(s), 2);
  const gone = edit(s, { do: 'removeUpdate', id: 2 });
  assert.equal(edit(gone, { do: 'checked', key: 2, problems: bad }).updates.length, 1);
  assert.equal(problemCount(edit(gone, { do: 'checked', key: 2, problems: bad })), 1);
});

test('a check that did not answer is said in the box\'s list, and the problems it had still stand', () => {
  const bad = [{ line: 2, message: 'Curly braces' }];
  let s = run(start(data(), TAGS), { do: 'checked', key: 1, problems: bad }, { do: 'checked', key: 'story', problems: bad });
  s = run(s, { do: 'checkFailed', key: 1 }, { do: 'checkFailed', key: 'story' });
  assert.equal(s.updates[0].failed, true);
  assert.equal(s.storyFailed, true);
  assert.equal(problemCount(s), 2);
  // The next answer clears it.
  s = run(s, { do: 'checked', key: 1, problems: [] }, { do: 'checked', key: 'story', problems: [] });
  assert.equal(s.updates[0].failed, false);
  assert.equal(s.storyFailed, false);
  // So does drawing the updates again.
  s = run(s, { do: 'checkFailed', key: 1 }, { do: 'addUpdate', today: '2026-12-24' });
  assert.equal(s.updates[0].failed, false);
  assert.match(STORY_UNCHECKED, /^Couldn’t check the text just now/);
  assert.match(UPDATE_UNCHECKED, /^Couldn’t check this update just now/);
});

test('the server\'s problems are shared out: "Update N" counts in date order, the rest is the story\'s', () => {
  const updates = [{ id: 1, date: '2025-05-05' }, { id: 2, date: '2024-01-01' }, { id: 3, date: '2025-05-05' }];
  const shared = shareProblems([
    { line: 3, message: 'A { is being read as code.' },
    { line: 1, message: 'Update 1: HTML tags like <b> aren\'t allowed' },
    { line: null, message: 'Update 3: Pictures take plain text — add photos and video with Add photos or video' },
    { line: 2, message: 'Update 3: second\nline' },
    { line: 4, message: 'Update 9: no such update' },
  ], updates);
  assert.deepEqual(shared.story, [
    { line: 3, message: 'A { is being read as code.' },
    { line: 4, message: 'Update 9: no such update' },
  ]);
  assert.deepEqual([...shared.byUpdate], [
    [2, [{ line: 1, message: 'HTML tags like <b> aren\'t allowed' }]],
    [3, [{ line: null, message: 'Pictures take plain text — add photos and video with Add photos or video' }, { line: 2, message: 'second\nline' }]],
  ]);

  let s = run(start(data(), TAGS), { do: 'checked', key: 1, problems: [{ line: 1, message: 'old' }] }, { do: 'checkFailed', key: 'story' });
  s = edit(s, { do: 'refused', problems: [{ line: 5, message: 'story trouble' }] });
  assert.deepEqual(s.storyProblems, [{ line: 5, message: 'story trouble' }]);
  assert.equal(s.storyFailed, false);
  assert.deepEqual(s.updates[0].problems, []);
});

/* ---- what stops a save, and the line at the foot ---- */

test('what stops a save, in the order the page checks', () => {
  const where = { pos: false, name: '' };
  let s = start(fresh(), TAGS);
  s = edit(s, { do: 'checked', key: 'story', problems: [{ line: 1, message: 'x' }] });
  assert.equal(blocker(s, where), '1 problem to fix before saving');
  s = run(s, { do: 'addUpdate', today: '2026-12-24' }, { do: 'checked', key: 1, problems: [{ line: 1, message: 'y' }] });
  assert.equal(blocker(s, where), '2 problems to fix before saving');
  s = run(s, { do: 'checked', key: 'story', problems: [] }, { do: 'checked', key: 1, problems: [] });
  assert.equal(blocker(s, where), 'Add at least one photo or video.');
  s = edit(s, upload('a.jpg'));
  assert.equal(blocker(s, where), 'Give it a title.');
  s = edit(s, { do: 'title', value: '   ' });
  assert.equal(blocker(s, where), 'Give it a title.');
  s = edit(s, { do: 'title', value: '???' });
  assert.equal(blocker(s, where), 'Give it a web address — letters a–z, numbers and hyphens');
  s = edit(s, { do: 'title', value: 'Lake' });
  s = edit(s, { do: 'date', value: '' });
  assert.equal(blocker(s, where), 'Give it a date.');
  s = run(s, { do: 'date', value: '2026-12-24' }, { do: 'author', id: 'andy', on: false });
  assert.equal(blocker(s, where), 'Tick who wrote it.');
  s = edit(s, { do: 'author', id: 'beth', on: true });
  assert.equal(blocker(s, { pos: true, name: '  ' }), 'Give the place a name, or remove the position.');
  assert.equal(blocker(s, { pos: true, name: 'Hanoi' }), 'Write something in each update, or remove it.');
  s = edit(s, { do: 'updateDate', id: 1, value: '' });
  assert.equal(blocker(s, where), 'Give each update a date.');
  s = run(s, { do: 'updateDate', id: 1, value: '2026-12-24' }, { do: 'updateText', id: 1, value: ' \n ' });
  assert.equal(blocker(s, where), 'Write something in each update, or remove it.');
  s = edit(s, { do: 'updateText', id: 1, value: 'Went back.' });
  assert.equal(blocker(s, where), null);
});

test('the line at the foot: uploads first, then what stops the save, then whether anything changed', () => {
  assert.equal(statusText(1, 'Give it a title.', true), 'Adding 1 photo…');
  assert.equal(statusText(3, null, false), 'Adding 3 photos…');
  assert.equal(statusText(0, 'Give it a title.', true), 'Give it a title.');
  assert.equal(statusText(0, null, true), 'Unsaved changes');
  assert.equal(statusText(0, null, false), 'No unsaved changes');
  assert.equal(statusText(1, null, true, 1), 'Adding 1 video…');
  assert.equal(statusText(3, null, true, 1), 'Adding 2 photos and 1 video…');
  assert.equal(statusText(0, null, true, 0, '1 new video'), 'Unsaved changes: 1 new video');
});

/* ---- what counts as changed, and what a save sends ---- */

test('the story is stored with one newline at its end, an update with none', () => {
  assert.equal(story('One.\n\nTwo.  \n\n\n'), 'One.\n\nTwo.\n');
  assert.equal(story('  \n '), '');
  assert.equal(story('\nLeading stays.'), '\nLeading stays.\n');
  assert.equal(updateText('Later.\n \n'), 'Later.');
});

test('trailing space typed into the story is not a change; a word is', () => {
  const s = start(data(), TAGS);
  const here = { name: 'Hanoi', ...HANOI };
  const orig = snapshot(pictureNow(s, here));
  assert.equal(snapshot(pictureNow(edit(s, { do: 'body', value: 'A street of noodles.\n\n  ' }), here)), orig);
  assert.equal(snapshot(pictureNow(edit(s, { do: 'title', value: ' The  Old Quarter ' }), here)), orig);
  assert.notEqual(snapshot(pictureNow(edit(s, { do: 'body', value: 'A street of soup.\n' }), here)), orig);
  assert.notEqual(snapshot(pictureNow(edit(s, { do: 'draft', on: true }), here)), orig);
  assert.notEqual(snapshot(pictureNow(edit(s, { do: 'trip', value: '' }), here)), orig);
  assert.notEqual(snapshot(pictureNow(s, { name: 'Hanoi' })), orig);
  assert.notEqual(snapshot(pictureNow(s, null)), orig);
  assert.equal(pictureNow(edit(s, { do: 'trip', value: '' }), here).trip, null);
});

test('a save carries the uploads still waiting, and where a new position came from', () => {
  let s = run(start(fresh(), TAGS), { do: 'title', value: 'Lake' }, upload('a.jpg'), upload('b.jpg'));
  assert.deepEqual(stagedOf(s), [
    { src: '/photos/pictures/lake/01-a.jpg', token: 'tok-a.jpg' },
    { src: '/photos/pictures/lake/02-b.jpg', token: 'tok-b.jpg' },
  ]);
  // The photo paths follow the address.
  s = edit(s, { do: 'slug', value: 'ho-guom' });
  const picture = pictureNow(s, { name: 'Hanoi', ...HANOI });
  const body = saveBody(s, picture, 'found', null);
  assert.equal(body.slug, 'ho-guom');
  assert.equal(body.isNew, true);
  assert.equal(body.version, null);
  assert.deepEqual(body.staged.map((x) => x.src), ['/photos/pictures/ho-guom/01-a.jpg', '/photos/pictures/ho-guom/02-b.jpg']);
  assert.deepEqual(body.picture.location, { name: 'Hanoi', ...HANOI, source: 'found' });
  // What "changed" is measured against never holds the source.
  assert.deepEqual(picture.location, { name: 'Hanoi', ...HANOI });
});

test('no source goes along for the position the file came with, or for a name alone', () => {
  const s = start(data(), TAGS);
  const kept = pictureNow(s, { name: 'Hanoi', ...HANOI });
  assert.equal(saveBody(s, kept, null, 'v1').picture, kept);
  const named = pictureNow(s, { name: 'Hanoi' });
  assert.equal(saveBody(s, named, 'typed', 'v1').picture, named);
  const none = pictureNow(s, null);
  assert.equal(saveBody(s, none, 'photo', 'v1').picture, none);
  assert.equal(saveBody(s, kept, null, 'v7').version, 'v7');
  assert.deepEqual(saveBody(s, kept, null, 'v1').staged, []);
});

test('after a save the uploads it carried are saved, and the updates are in date order', () => {
  let s = run(start(data(), TAGS), upload('c.jpg'), upload('d.jpg'));
  s = run(s, { do: 'addUpdate', today: '2023-01-01' }, { do: 'updateText', id: 2, value: 'Earlier.' }, { do: 'checkFailed', key: 1 });
  const sent = pictureNow(s, null);
  const names = stagedOf(s).map((x) => x.src.split('/').pop()!).slice(0, 1); // only c.jpg was in this save
  const after = edit(s, { do: 'saved', names });
  assert.deepEqual(after.photos.map((p) => [p.name, p.token]), [
    ['01-street.jpg', undefined], ['02-lake.jpg', undefined], ['03-c.jpg', undefined], ['04-d.jpg', 'tok-d.jpg'],
  ]);
  assert.equal('token' in after.photos[2], false);
  assert.deepEqual(after.updates.map((u) => u.id), [2, 1]);
  assert.equal(after.updates[1].failed, false);
  // What was sent is what's saved…
  assert.equal(savedSnapshot(sent), snapshot(pictureNow(after, null)));
  // …and anything typed since is still unsaved.
  assert.notEqual(savedSnapshot(sent), snapshot(pictureNow(edit(after, { do: 'body', value: 'More.' }), null)));
});

test('updates on the same day keep their order through a save, and an unmoved list is left alone', () => {
  let s = run(start(data(), TAGS), { do: 'addUpdate', today: '2024-03-01' }, { do: 'addUpdate', today: '2024-03-01' }, { do: 'checkFailed', key: 2 });
  const after = edit(s, { do: 'saved', names: [] });
  assert.equal(after.updates, s.updates);
  assert.equal(after.updates[1].failed, true);
  s = edit(s, { do: 'updateDate', id: 1, value: '2024-03-02' });
  assert.deepEqual(edit(s, { do: 'saved', names: [] }).updates.map((u) => u.id), [2, 3, 1]);
});

/* ---- the answers to a save ---- */

test('what a refused save says', () => {
  assert.deepEqual(refusedNote(409, 'conflict', { isNew: false, slug: 'lake' }), {
    note: { tone: 'error', text: 'Someone else saved this since you opened it — reload to see their changes' }, taken: false,
  });
  assert.deepEqual(refusedNote(409, 'conflict', { isNew: true, slug: 'lake' }), {
    note: { tone: 'error', text: 'Nothing was saved: there are already photos at that web address. Change it and save again.' }, taken: false,
  });
  const taken = refusedNote(409, 'a picture already has that web address', { isNew: true, slug: 'lake' });
  assert.equal(taken.taken, true);
  assert.equal(taken.note.open, 'lake');
  assert.equal(
    `${taken.note.text}${TAKEN_NOTE.link}${TAKEN_NOTE.after}`,
    'Nothing was saved: a picture already has that web address. It may be the picture you just saved — open it — or change the web address to save a new one.',
  );
  for (const [status, reason] of [
    [400, 'the title must be 1–200 characters'], [404, 'not a picture'], [429, 'too many saves in the last hour — try again shortly'], [500, 'HTTP 500'],
  ] as const) {
    assert.deepEqual(refusedNote(status, reason, { isNew: true, slug: 'lake' }), { note: { tone: 'error', text: `Nothing was saved: ${reason}` }, taken: false });
  }
});

test('what a save that went through says', () => {
  assert.equal(savedNote(null, false, true), 'Nothing needed saving.');
  assert.equal(savedNote(undefined, true, false), 'Nothing needed saving.');
  assert.equal(savedNote('abc1234', true, true), "Saved as a draft (abc1234). It isn't on the site until you untick Draft.");
  assert.equal(savedNote('abc1234', false, true), 'Published as abc1234. The live site updates in a minute or two.');
  assert.equal(savedNote('abc1234', false, false), 'Saved on this laptop as abc1234. Publish from the Tags page.');
});

test('the note kept across a reload: a new picture moves on, its editor shows the note, anything old is dropped', () => {
  const now = 1_800_000_000_000;
  assert.equal(FLASH, 'pe-flash');
  const moving = flashValue(now - 2000, '/admin/pictures/lake', false, 'Saved as a draft (abc). It isn\'t on the site | yet.');
  assert.equal(moving, `${now - 2000}|/admin/pictures/lake|0|Saved as a draft (abc). It isn't on the site | yet.`);
  // Still on the New picture page (a dev reload got in first): go to the picture.
  assert.deepEqual(readFlash(moving, now, { isNew: true, pathname: '/admin/pictures/new' }), { do: 'go', href: '/admin/pictures/lake' });
  // Arrived: say it, and mark it as arrived.
  assert.deepEqual(readFlash(moving, now, { isNew: false, pathname: '/admin/pictures/lake' }), {
    do: 'note', note: 'Saved as a draft (abc). It isn\'t on the site | yet.',
    keep: `${now - 2000}|/admin/pictures/lake|1|Saved as a draft (abc). It isn't on the site | yet.`,
  });
  // A note for another picture is left where it is.
  assert.deepEqual(readFlash(moving, now, { isNew: false, pathname: '/admin/pictures/other' }), { do: 'leave' });
  // One that has arrived doesn't send a fresh New picture page anywhere.
  const arrived = flashValue(now - 2000, '/admin/pictures/lake', true, 'x');
  assert.deepEqual(readFlash(arrived, now, { isNew: true, pathname: '/admin/pictures/new' }), { do: 'leave' });
  // Nor does an address that isn't a picture's editor.
  assert.deepEqual(readFlash(`${now}|https://example.com/|0|x`, now, { isNew: true, pathname: '/admin/pictures/new' }), { do: 'leave' });
  assert.deepEqual(readFlash(flashValue(now - 15_000, '/admin/pictures/lake', false, 'x'), now, { isNew: true, pathname: '/admin/pictures/new' }), { do: 'forget' });
  assert.deepEqual(readFlash(null, now, { isNew: true, pathname: '/admin/pictures/new' }), { do: 'forget' });
  assert.deepEqual(readFlash('nonsense', now, { isNew: true, pathname: '/admin/pictures/new' }), { do: 'forget' });
});

/* ---- checking the text ---- */

test('a check sends the text, and the spots to underline only when there are some', () => {
  assert.deepEqual(previewBody('Words.'), { body: 'Words.' });
  assert.deepEqual(previewBody('Words.', []), { body: 'Words.' });
  assert.deepEqual(previewBody('Words.', [[0, 5, 1, 'spelling']]), { body: 'Words.', marks: [[0, 5, 1, 'spelling']] });
});

test('a component in the text is a problem of the picture\'s own', () => {
  const no = 'Pictures take plain text — add photos and video with Add photos or video';
  assert.deepEqual(checkedOf({ problems: [], html: '<p>Fine.</p>' }, no), { problems: [], html: '<p>Fine.</p>' });
  for (const html of ['<figure class="photo photo--wide"><img></figure>', '<blockquote class="pull"><p>q</p></blockquote>', '<aside class="note"></aside>']) {
    assert.deepEqual(checkedOf({ problems: [], html }, no).problems, [{ line: null, message: no }]);
  }
  // A plain quote is Markdown's own.
  assert.deepEqual(checkedOf({ problems: [], html: '<blockquote><p>q</p></blockquote>' }, no).problems, []);
  // Text that won't build comes back with no HTML at all.
  const broken = [{ line: 2, message: 'A { is being read as code.' }];
  assert.deepEqual(checkedOf({ problems: broken, html: null }, no), { problems: broken, html: null });
});

test('an answer with no list of problems is a check that failed, never one that passed', () => {
  const no = 'Pictures take plain text';
  // What a broken answer is read as (src/admin/ui/api.ts): nothing at all.
  assert.throws(() => checkedOf({}, no));
  assert.throws(() => checkedOf({ html: '<p>Fine.</p>' }, no));
});

/* ---- where ---- */

test('the position check is told the chosen trip\'s countries, and nothing when there is no trip', () => {
  const trips = { vietnam: ['VN'], overland: ['VN', 'LA'] };
  assert.deepEqual(countriesFor('overland', trips), ['VN', 'LA']);
  assert.equal(countriesFor('', trips), undefined);
  assert.equal(countriesFor('gone', trips), undefined);
});
