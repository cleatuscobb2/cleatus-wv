/** Run with: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHAPES } from '../../reel.ts';
import { CLOSEST, WHOLE_FILLS, closeAt, drift, inView, mixedBox, out, pieceNeeded, pointDown, pointIn, seen, sameShape, sizeFor, wholeAt, within, wordsGoHigh, type Box } from './framing.ts';

const near = (a: number, b: number, by = 1e-6) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);
const { tall, wide } = SHAPES;
const land = { w: 2500, h: 1400 };
const upright = { w: 900, h: 1450 };
const holds = (out: Box, of: Box) => of.x >= out.x - 1e-9 && of.y >= out.y - 1e-9 && of.x + of.w <= out.x + out.w + 1e-9 && of.y + of.h <= out.y + out.h + 1e-9;

test('shots move in and out in turn, never past the closest, and a video or a whole picture moves less', () => {
  const [a, b] = [drift(0, 2), drift(1, 2)];
  assert.ok(a[0] === 1 && a[1] > 1.1 && b[0] === a[1] && b[1] === 1);
  assert.ok(drift(0, 7)[1] <= CLOSEST);
  assert.ok(drift(0, 0.6)[1] < a[1]);
  assert.ok(drift(0, 2, 'video')[1] < a[1] && drift(0, 2, 'whole')[1] < drift(0, 2, 'video')[1]);
  near(closeAt([1, 1.2], 0), 1); near(closeAt([1, 1.2], 1), 1.2); near(closeAt([1, 1.21], 0.5), 1.1);
});

test('the screen is filled with the picture’s own shape, whichever way either lies', () => {
  for (const screen of [tall, wide]) for (const pic of [land, upright, { w: 700, h: 700 }]) for (const close of [1, 1.1, CLOSEST]) {
    const v = inView(pic, screen, [0.5, 0.5], close);
    near((v.w * pic.w) / (v.h * pic.h), screen.w / screen.h);
    near(Math.max(v.w, v.h) * close, 1);
  }
});

test('the point to keep in view is in the middle, or as near it as the edge allows', () => {
  const v = inView(land, tall, [0.7, 0.5], 1);
  near(v.x + v.w / 2, 0.7);
  const edge = inView(land, tall, [0.98, 0.1], 1);
  near(edge.x + edge.w, 1); near(edge.y, 0);
  for (const f of [0, 0.2, 0.5, 0.9, 1]) {
    const got = inView(upright, wide, [f, f], 1.1);
    assert.ok(got.x >= 0 && got.y >= 0 && got.x + got.w <= 1 + 1e-9 && got.y + got.h <= 1 + 1e-9);
    assert.ok(f >= got.x && f <= got.x + got.w && f >= got.y && f <= got.y + got.h, `${f} is in view`);
  }
});

test('the piece kept of a picture holds everything the shot ever shows, and is no bigger than it needs', () => {
  for (const screen of [tall, wide]) for (const pic of [land, upright]) for (const f of [[0, 0], [0.3, 0.8], [1, 0.5]] as [number, number][]) {
    const { piece, size } = pieceNeeded(pic, screen, f);
    for (const close of [1, 1.05, 1.13, CLOSEST]) {
      const v = inView(pic, screen, f, close);
      assert.ok(holds(piece, v));
      const inside = within(v, piece);
      assert.ok(holds({ x: 0, y: 0, w: 1, h: 1 }, inside));
      near(piece.x + inside.x * piece.w, v.x);
    }
    assert.ok(size.w <= Math.ceil(screen.w * CLOSEST) && size.h <= Math.ceil(screen.h * CLOSEST));
    assert.ok(size.w <= pic.w && size.h <= pic.h);
  }
  assert.deepEqual(sizeFor({ w: 400, h: 300 }, { w: 1000, h: 1000 }), { w: 400, h: 300 });
  assert.deepEqual(sizeFor({ w: 4000, h: 3000 }, { w: 1000, h: 1000 }), { w: 1333, h: 1000 });
});

test('a picture shown whole is never cut, keeps its shape, and sits above the words when there is room', () => {
  for (const screen of [tall, wide]) for (const pic of [land, upright, { w: 700, h: 700 }]) for (const close of [1, 1.03, 1.06]) {
    const b = wholeAt(pic, screen, close, 1.06);
    assert.ok(holds({ x: 0, y: 0, ...screen }, b));
    near(b.w / b.h, pic.w / pic.h);
  }
  const b = wholeAt(land, tall, 1.06, 1.06);
  near(b.w, tall.w * WHOLE_FILLS); assert.ok(b.y + b.h / 2 < tall.h / 2);
  near(wholeAt(upright, wide, 1.06, 1.06).h, wide.h * WHOLE_FILLS);
  // A phone's own upright video is narrower than the tall cut. It fills the height, with the same edge above and below.
  const film = wholeAt({ w: 720, h: 1280 }, tall, 1.06, 1.06);
  near(film.h, tall.h * WHOLE_FILLS); near(film.y, tall.h - film.y - film.h);
  assert.ok(sameShape({ w: 3000, h: 4000 }, tall) && !sameShape({ w: 720, h: 1280 }, tall));
  assert.ok(sameShape({ w: 1280, h: 720 }, wide) && sameShape({ w: 2500, h: 1406 }, wide) && !sameShape(upright, wide) && !sameShape({ w: 1500, h: 1000 }, wide));
});

test('a piece of a picture, and a point in it, are the same place either way about', () => {
  const piece = { x: 0.1, y: 0.2, w: 0.5, h: 0.6 };
  const part = { x: 0.2, y: 0.1, w: 0.4, h: 0.5 };
  const back = within(out(part, piece), piece);
  for (const k of ['x', 'y', 'w', 'h'] as const) near(back[k], part[k]);
  assert.deepEqual(pointIn([0.1, 0.8], piece).map((n) => Math.round(n * 1e6) / 1e6), [0, 1]);
  assert.deepEqual(pointIn([0, 1], piece), [0, 1], 'one outside it is at its edge');
  assert.deepEqual([mixedBox(piece, part, 0), mixedBox(piece, part, 1)], [piece, part]);
});

test('all a shot can show between two flights is in the piece that is kept of its photo', () => {
  const parts: [Box, Box] = [{ x: 0, y: 0, w: 0.98, h: 0.8 }, { x: 0.02, y: 0.1, w: 0.95, h: 0.9 }];
  for (const screen of [tall, wide]) for (const pic of [land, upright]) for (const x of [0.1, 0.5, 0.95]) {
    const { piece } = pieceNeeded(pic, screen, [x, 0.4], parts);
    for (const t of [0, 0.3, 0.7, 1]) for (const close of [1, 1.1]) {
      const view = seen(pic, screen, [x, 0.4], close, parts, t);
      assert.ok(holds(piece, view), JSON.stringify([screen, pic, x, t, close, piece, view]));
      near((view.w * pic.w) / (view.h * pic.h), screen.w / screen.h);
      if (t === 0 || t === 1) assert.ok(holds(parts[t], view));
    }
  }
});

/** The shapes photographs and videos come in, and one odd long one of each. */
const SHAPED = [[4, 3], [3, 4], [3, 2], [2, 3], [16, 9], [9, 16], [1, 1], [21, 9], [1, 2]].map(([w, h]) => ({ w: w * 200, h: h * 200 }));

test('the middle, which a shot has until it is tapped, leaves the words low', () => {
  for (const screen of [tall, wide]) for (const pic of SHAPED) for (const whole of [false, true]) {
    assert.equal(wordsGoHigh({ focus: [0.5, 0.5], whole }, pic, screen), false, JSON.stringify([screen, pic, whole]));
    assert.equal(wordsGoHigh({ focus: [0.5, 0.2], whole }, pic, screen), false);
  }
});

test('what is low in the frame sends the words up, and what the frame has moved to the middle does not', () => {
  assert.equal(wordsGoHigh({ focus: [0.3, 0.75], whole: false }, { w: 1574, h: 1582 }, tall), true);
  near(pointDown({ focus: [0.3, 0.75], whole: false }, { w: 1574, h: 1582 }, tall), 0.75, 0.001);
  // The wide cut shows only a part of the same photo, with the face in the middle of it, until the face is at the photo's very foot.
  near(pointDown({ focus: [0.3, 0.7], whole: false }, { w: 1574, h: 1582 }, wide), 0.5);
  assert.equal(wordsGoHigh({ focus: [0.3, 0.7], whole: false }, { w: 1574, h: 1582 }, wide), false);
  assert.equal(wordsGoHigh({ focus: [0.3, 0.9], whole: false }, { w: 1574, h: 1582 }, wide), true);
  // A wide photo shown whole on the tall cut stands high, so only what is near its foot is low.
  assert.equal(wordsGoHigh({ focus: [0.5, 0.6], whole: true }, land, tall), false);
  assert.equal(wordsGoHigh({ focus: [0.5, 0.9], whole: true }, land, tall), true);
});

test('the point is never lower while the shot moves than where it is judged to be', () => {
  for (const screen of [tall, wide]) for (const pic of SHAPED) for (const y of [0.5, 0.55, 0.62, 0.7, 0.85, 1]) for (const close of [1, 1.04, 1.12, CLOSEST]) {
    const seen = inView(pic, screen, [0.5, y], close);
    assert.ok((y - seen.y) / seen.h <= pointDown({ focus: [0.5, y], whole: false }, pic, screen) + 1e-9);
    if (sameShape(pic, screen)) continue;
    const card = wholeAt(pic, screen, close, CLOSEST);
    assert.ok((card.y + y * card.h) / screen.h <= pointDown({ focus: [0.5, y], whole: true }, pic, screen) + 1e-9);
  }
});
