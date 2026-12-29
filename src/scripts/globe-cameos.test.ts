import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arc, isTap, nextShot, openingShot, placesOf, rota, type CameoPhoto, type Hand, type Place } from './globe-cameos.ts';

const post = (over: Partial<CameoPhoto>): CameoPhoto => ({
  lat: 21.03, lng: 105.85, caption: '', when: '', place: 'Hanoi', media: [{ src: '/a.jpg', thumb: '/a.webp' }], ...over,
});
const album = (name: string, n: number, over: Partial<CameoPhoto> = {}) =>
  post({ place: name, media: Array.from({ length: n }, (_, i) => ({ src: `/${name}-${i + 1}` })), ...over });
const video = post({ place: 'Train Street', media: [{ src: '/v.mp4', thumb: '/v.webp', clip: '/v-clip.mp4', video: true }] });
/** Shuffles as Math.random would, but the same way for the same number, so a crowd can't fail by bad luck. */
const drawn = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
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
  // On a phone's two cards an unlucky draw can take a few turns to reach everyone.
  for (const [max, turns] of [[2, 6], [4, 3]]) {
    for (let seed = 0; seed < 12; seed++) {
      const { opened, most, places } = spin(crowd, max, turns, drawn(seed));
      assert.equal(places.length, 14);
      assert.equal(opened.size, 14, `${max} cards, draw ${seed}: ${[...opened.keys()].join()}`);
      assert.ok(most <= max, `${most} up at once`);
    }
  }
});

test('a chosen picture’s card gets in every time round, even when the cards are full', () => {
  const crowd = Array.from({ length: 10 }, (_, i) => album(`p${i}`, 3, { lat: -20 + i * 6, lng: 100 + (i % 4) * 2 }));
  const { opened } = spin([...crowd, { ...video, pin: true }], 2, 4);
  assert.equal(opened.get('Train Street'), 4);
});

test('a chosen picture keeps its spot no longer than any other while places nobody has seen are waiting', () => {
  const [a, b, c, d] = placesOf([
    album('a', 1, { lng: 100, pin: true }), album('b', 1, { lng: 101, lat: 40 }), album('c', 1, { lng: 102, lat: 0 }), album('d', 1, { lng: 103, lat: -20 }),
  ], still);
  const r = rota([a, b, c, d]);
  const centre = { lng: 95, lat: 20 };
  r.step(0, centre, 2).open.forEach(openingShot);
  assert.ok(r.up.has(a));
  assert.deepEqual(r.step(7_000, centre, 2).close, []);
  const { open, close } = r.step(9_000, centre, 2);
  assert.equal(open.length, 2);
  assert.ok(close.includes(a));
});

test('chosen pictures side by side all come up every time round, and the rest still get a turn', () => {
  // Two chosen side by side, as Idaho and Nebraska are, among a crowd, on a phone's two cards.
  const chosen = [
    album('idaho', 1, { lat: 44, lng: 245, pin: true }), album('nebraska', 1, { lat: 41, lng: 259, pin: true }),
  ];
  const crowd = Array.from({ length: 8 }, (_, i) => album(`p${i}`, 1, { lat: -10 + i * 6, lng: 248 + (i % 4) * 3 }));
  const { opened, most } = spin([...crowd, ...chosen], 2, 3);
  assert.equal(most, 2);
  for (const c of ['idaho', 'nebraska']) assert.ok(opened.get(c)! >= 3, `${c} opened ${opened.get(c)} times in 3 turns`);
  assert.equal(opened.size, 10, [...opened.keys()].join());
});

test('a chosen picture that made way does not come straight back, and is owed its card the next time round', () => {
  const [a, b, c] = placesOf([
    album('a', 1, { lng: 100, pin: true }), album('b', 1, { lng: 102, lat: 40, pin: true }), album('c', 1, { lng: 104, lat: 0 }),
  ], still);
  const r = rota([a, b, c]);
  const at = (lng: number) => ({ lng, lat: 20 });
  assert.deepEqual(new Set(r.step(0, at(95), 2).open), new Set([a, b]));
  [a, b].forEach(openingShot);
  assert.deepEqual(r.step(4_000, at(96), 2), { open: [], close: [] }); // not before it has had its time
  const first = r.step(9_000, at(97), 2);
  assert.deepEqual(first.open, [c]);
  assert.equal(first.close.length, 1);
  openingShot(c);
  const [out] = first.close;
  for (let s = 10; s < 14; s++) assert.ok(!r.step(s * 1000, at(97), 2).open.includes(out), 'came straight back');
  // Everyone has been seen, so the other chosen one is left up.
  assert.ok(r.up.has(out === a ? b : a));
  // Round again: both are owed their card.
  r.step(60_000, at(200), 2);
  assert.deepEqual(new Set(r.step(180_000, at(95), 2).open), new Set([a, b]));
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

/* ---- turned by hand ---- */

const inHand = (over: Partial<Hand<CameoPhoto>> = {}): Hand<CameoPhoto> => ({ seen: () => true, pointedAt: () => false, rush: false, ...over });
const no = () => false;
const names = (list: Place<CameoPhoto>[]) => list.map((p) => p.posts[0].place).sort();

test('turned by hand, places open on every side of the middle, nearest first', () => {
  const places = placesOf([
    album('west', 1, { lng: 80, lat: 20 }), album('north', 1, { lng: 100, lat: 45 }), album('south', 1, { lng: 100, lat: 0 }), album('far', 1, { lng: 160, lat: 20 }),
  ], still);
  const centre = { lng: 100, lat: 20 };
  assert.deepEqual(names(rota(places).step(0, centre, 4, no, inHand()).open), ['north', 'south', 'west']);
  assert.deepEqual(names(rota(places).step(0, centre, 2, no, inHand()).open), ['south', 'west']);
  // By itself it turns one way, and a place already past the middle waits for the next time round.
  assert.deepEqual(names(rota(places).step(0, centre, 4).open), ['north', 'south']);
});

test('a card rides along under a hand, and gives way at once to a nearer place when it is far out', () => {
  const [a, b] = placesOf([album('a', 1, { lng: 100, lat: 0 }), album('b', 1, { lng: 180, lat: 0 })], still);
  const r = rota([a, b]);
  const busy = () => true; // both still showing their first picture
  assert.deepEqual(r.step(0, { lng: 100, lat: 0 }, 1, busy, inHand()).open, [a]);
  assert.deepEqual(r.step(500, { lng: 130, lat: 0 }, 1, busy, inHand()), { open: [], close: [] });
  // 45 degrees out, and b is 35 degrees away on the other side.
  assert.deepEqual(r.step(1000, { lng: 145, lat: 0 }, 1, busy, inHand({ pointedAt: (p) => p === a })), { open: [], close: [] });
  assert.deepEqual(r.step(1200, { lng: 145, lat: 0 }, 1, busy, inHand()), { open: [b], close: [a] });
});

test('a card goes once it is round the side of the globe or off the screen', () => {
  for (const [centre, hand] of [[{ lng: 170, lat: 0 }, inHand()], [{ lng: 100, lat: 0 }, inHand({ seen: no })]] as const) {
    const [a] = placesOf([album('a', 1, { lng: 100, lat: 0 })], still);
    const r = rota([a]);
    r.step(0, { lng: 100, lat: 0 }, 2, no, inHand());
    assert.deepEqual(r.step(200, centre, 2, no, hand).close, [a]);
  }
});

test('flung round, nothing new opens until it slows', () => {
  const r = rota(placesOf([album('a', 1, { lng: 100, lat: 0 })], still));
  assert.deepEqual(r.step(0, { lng: 100, lat: 0 }, 2, no, inHand({ rush: true })).open, []);
  assert.equal(r.step(200, { lng: 100, lat: 0 }, 2, no, inHand()).open.length, 1);
});

test('left still where a hand let go, every place in view gets its turn', () => {
  const places = placesOf(Array.from({ length: 7 }, (_, i) => album(`p${i}`, 2, { lng: 100 + (i % 4) * 4, lat: i * 5 })), still);
  const r = rota(places);
  const seen = new Set<string>();
  for (let ms = 0; ms < 40_000; ms += 200) for (const p of r.step(ms, { lng: 104, lat: 15 }, 2, no, inHand()).open) { openingShot(p); seen.add(p.posts[0].place); }
  assert.equal(seen.size, 7, [...seen].join());
});

test('grabbing it leaves the cards that are up where they are', () => {
  const places = placesOf([album('a', 1, { lng: 110, lat: 20 }), album('b', 1, { lng: 104, lat: 60 })], still);
  const r = rota(places);
  assert.equal(r.step(0, { lng: 100, lat: 20 }, 4).open.length, 2);
  assert.deepEqual(r.step(200, { lng: 100, lat: 20 }, 4, no, inHand()), { open: [], close: [] });
});

test('degrees across the globe', () => {
  assert.ok(Math.abs(arc({ lng: 0, lat: 0 }, { lng: 90, lat: 0 }) - 90) < 0.1);
  assert.ok(Math.abs(arc({ lng: 179, lat: 0 }, { lng: -179, lat: 0 }) - 2) < 0.01);
});

/* ---- under a finger ---- */

test('a tap may wobble, but a drag, a long hold and one finger of a pinch are not taps', () => {
  const at = (clientX: number, timeStamp: number, isPrimary = true) => ({ clientX, clientY: 50, timeStamp, isPrimary });
  assert.equal(isTap(at(100, 1000), at(106, 1120), -1), true);
  assert.equal(isTap(at(100, 1000), at(112, 1120), -1), false); // dragged
  assert.equal(isTap(at(100, 1000), at(101, 1900), -1), false); // held on to
  assert.equal(isTap(at(100, 1000), at(100, 1200), 1080), false); // a second finger came down meanwhile
  assert.equal(isTap(at(100, 1000), at(100, 1200), 1000), false); // or was there first
  assert.equal(isTap(at(100, 1000, false), at(100, 1200, false), -1), false);
  assert.equal(isTap(at(100, 1000), at(100, 1200), 400), true); // a pinch that is over
});
