import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextShot, openingShot, placesOf, rota, type CameoPhoto, type Place } from './globe-cameos.ts';

const post = (over: Partial<CameoPhoto>): CameoPhoto => ({
  lat: 21.03, lng: 105.85, caption: '', when: '', place: 'Hanoi', media: [{ src: '/a.jpg', thumb: '/a.webp' }], ...over,
});
const album = (name: string, n: number, over: Partial<CameoPhoto> = {}) =>
  post({ place: name, media: Array.from({ length: n }, (_, i) => ({ src: `/${name}-${i + 1}` })), ...over });
const video = post({ place: 'Train Street', media: [{ src: '/v.mp4', thumb: '/v.webp', clip: '/v-clip.mp4', video: true }] });
/** Always the same "random", so an order can be written down. */
const still = () => 0;
const run = <P extends CameoPhoto>(p: Place<P>, n: number) => [openingShot(p), ...Array.from({ length: n - 1 }, () => nextShot(p))].map((s) => s.still);

/* ---- within a place ---- */

test('every picture of a place gets a turn before any gets a second, however big the album', () => {
  const [p] = placesOf([album('big', 9), album('one', 1), album('two', 2)], still);
  assert.equal(p.shots.length, 12);
  const first = run(p, 12);
  assert.equal(new Set(first).size, 12);
  assert.deepEqual(Array.from({ length: 12 }, () => nextShot(p).still), first); // and round again
  // Each post is seen once before the album's second picture.
  assert.deepEqual(first.slice(0, 3).map((s) => s.slice(0, 4)).sort(), ['/big', '/one', '/two']);
});

test('a card that opens again goes on from where it left off', () => {
  const [p] = placesOf([album('a', 5)], still);
  assert.deepEqual(run(p, 2), ['/a-1', '/a-2']);
  assert.deepEqual(run(p, 2), ['/a-3', '/a-4']);
});

test('posts start in a different order from one visit to the next', () => {
  const posts = ['a', 'b', 'c', 'd', 'e'].map((n) => album(n, 1));
  const starts = new Set(Array.from({ length: 200 }, () => openingShot(placesOf(posts)[0]).still));
  assert.equal(starts.size, 5);
});

test('an album starts from any of its pictures, so the last ones aren’t only for people who stay', () => {
  const starts = new Set(Array.from({ length: 300 }, () => openingShot(placesOf([album('a', 6)])[0]).still));
  assert.equal(starts.size, 6);
  // Still in the album's own order from there.
  const [p] = placesOf([album('a', 4)], () => 0.5);
  assert.deepEqual(run(p, 4), ['/a-3', '/a-4', '/a-1', '/a-2']);
  // A chosen one opens on its cover.
  const chosen = new Set(Array.from({ length: 50 }, () => openingShot(placesOf([album('a', 6, { pin: true })])[0]).still));
  assert.deepEqual([...chosen], ['/a-1']);
});

test('a video on a card has its light clip and its still, and knows its own post', () => {
  const [p] = placesOf([video]);
  const s = openingShot(p);
  assert.equal(s.still, '/v.webp');
  assert.equal(s.clip, '/v-clip.mp4'); // never '/v.mp4', the full one
  assert.equal(s.post, video);
  assert.equal(s.media, video.media[0]);
  const [plain] = placesOf([album('a', 1)]);
  assert.equal(openingShot(plain).clip, undefined);
});

test('a video with no still and nothing light to play is left out, and a place with nothing to show is no place', () => {
  assert.deepEqual(placesOf([post({ media: [{ src: '/v.mp4', video: true }] })]), []);
});

test('a picture chosen for the globe opens its card every time, and the others follow in turn', () => {
  const chosen = { ...video, pin: true };
  const [p] = placesOf([album('a', 4), chosen], still);
  assert.equal(p.pinned, true);
  assert.deepEqual(run(p, 3), ['/v.webp', '/a-1', '/a-2']);
  assert.deepEqual(run(p, 3), ['/v.webp', '/a-3', '/a-4']);
});

/* ---- between places ---- */

/** Turns the globe `turns` times at 2 degrees a second and counts what each place was given. */
function spin(photos: CameoPhoto[], max: number, turns: number, rand: () => number = Math.random) {
  const places = placesOf(photos, rand);
  const r = rota(places);
  const opened = new Map<string, number>();
  let most = 0;
  const nextAt = new Map<Place<CameoPhoto>, number>();
  for (let ms = 0; ms < turns * 180_000; ms += 200) {
    const { open } = r.step(ms, { lng: 45 + ms / 500, lat: 20 }, max);
    for (const p of open) {
      opened.set(p.posts[0].place, (opened.get(p.posts[0].place) ?? 0) + 1);
      openingShot(p);
      nextAt.set(p, ms + 2400);
    }
    for (const p of r.up.keys()) if (ms >= nextAt.get(p)!) { nextShot(p); nextAt.set(p, ms + 2400); }
    most = Math.max(most, r.up.size);
  }
  return { opened, most, places };
}

test('in a crowd, every place gets its turn: long stories and big albums don’t keep the rest out', () => {
  const crowd = Array.from({ length: 14 }, (_, i) =>
    album(`p${i}`, i < 4 ? 12 : 1, { lat: -30 + i * 5, lng: 100 + (i % 5) * 3, caption: i < 4 ? 'So much to say. '.repeat(20) : '' }));
  for (const max of [2, 4]) {
    const { opened, most, places } = spin(crowd, max, 3);
    assert.equal(places.length, 14);
    assert.equal(opened.size, 14, `${max} cards: ${[...opened.keys()].join()}`);
    assert.ok(most <= max, `${most} up at once`);
  }
});

test('a chosen picture’s card gets in every time round, even when the cards are full', () => {
  const crowd = Array.from({ length: 10 }, (_, i) => album(`p${i}`, 3, { lat: -20 + i * 6, lng: 100 + (i % 4) * 2 }));
  const { opened } = spin([...crowd, { ...video, pin: true }], 2, 4);
  assert.equal(opened.get('Train Street'), 4);
});

test('a card with nobody waiting stays up until its place has gone by', () => {
  const r = rota(placesOf([album('alone', 3, { lng: 100 })]));
  assert.equal(r.step(0, { lng: 95, lat: 20 }, 2).open.length, 1);
  assert.deepEqual(r.step(60_000, { lng: 101, lat: 20 }, 2), { open: [], close: [] });
  assert.equal(r.step(61_000, { lng: 125, lat: 20 }, 2).close.length, 1);
});

test('a card being pointed at is not taken away for another', () => {
  const r = rota(placesOf([album('a', 1, { lng: 100 }), album('b', 1, { lng: 102, lat: 50 })], still));
  const [first] = r.step(0, { lng: 98, lat: 20 }, 1).open;
  openingShot(first);
  assert.equal(r.step(30_000, { lng: 98, lat: 20 }, 1, (p) => p === first).close.length, 0);
  assert.deepEqual(r.step(30_200, { lng: 98, lat: 20 }, 1).close, [first]);
});
