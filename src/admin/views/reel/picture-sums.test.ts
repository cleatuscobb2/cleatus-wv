/** Run with: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { JOINS, LOOKS } from '../../reel.ts';
import { topDown } from './copied.ts';
import { ReelError, inTime } from './errors.ts';
import { grainPattern } from './paint.ts';
import { gate, nextTry, soften } from './pictures.ts';
import { FINISH, JOIN_NUMBER, LOOK_NUMBER, SHOT, between } from './shaders.ts';

test('softening leaves a plain colour as it is and spreads a bright dot evenly', () => {
  const flat = new Uint8ClampedArray(20 * 12 * 4).map((_, i) => [200, 90, 30, 255][i % 4]);
  const before = flat.slice();
  soften(flat, { w: 20, h: 12 }, 3);
  assert.deepEqual(flat, before);

  const dot = new Uint8ClampedArray(21 * 21 * 4);
  dot[(10 * 21 + 10) * 4] = 255;
  for (let i = 3; i < dot.length; i += 4) dot[i] = 255;
  soften(dot, { w: 21, h: 21 }, 1);
  const red = (x: number, y: number) => dot[(y * 21 + x) * 4];
  assert.ok(red(10, 10) > red(11, 10) && red(11, 10) > 0 && red(10, 10) < 60);
  assert.deepEqual([red(9, 10), red(10, 9), red(10, 11)], [red(11, 10), red(11, 10), red(11, 10)]);
  assert.ok(dot.every((v, i) => i % 4 !== 3 || v === 255));
});

test('the grain is the same every time, and neither lightens nor darkens', () => {
  const [a, b] = [grainPattern(), grainPattern()];
  assert.deepEqual(a, b);
  const mean = a.reduce((s, v) => s + v, 0) / a.length;
  assert.ok(Math.abs(mean - 127.5) < 1, String(mean));
  const spread = Math.sqrt(a.reduce((s, v) => s + (v - mean) ** 2, 0) / a.length);
  assert.ok(Math.abs(spread - 255 / 8) < 1.5, String(spread));
});

test('every filter and join of a plan has its drawing', () => {
  for (const { value } of LOOKS) {
    assert.ok(FINISH[value]);
    assert.ok(value === 'as-shot' || SHOT.includes(`uLook == ${LOOK_NUMBER[value]}`), value);
  }
  assert.equal(new Set(Object.values(LOOK_NUMBER)).size, LOOKS.length);
  // A flight is painted from what it is made of, so it has no drawing of its own (stage.ts).
  for (const { value } of JOINS) assert.equal(value in JOIN_NUMBER, value !== 'fly', value);
  const half = between(FINISH['as-shot'], FINISH.camcorder, 0.5);
  assert.equal(half.split, FINISH.camcorder.split / 2);
  assert.deepEqual(between(FINISH['warm-film'], FINISH.camcorder, 1), FINISH.camcorder);
});

test('nothing is waited for longer than it is given', async () => {
  assert.equal(await inTime(Promise.resolve(3), 1, () => new Error('late')), 3);
  await assert.rejects(inTime(new Promise(() => {}), 0.01, () => new ReelError('It took too long.')), { name: 'ReelError', message: 'It took too long.' });
  await assert.rejects(inTime(Promise.reject(new Error('its own')), 1, () => new Error('late')), { message: 'its own' });
});

test('rows are turned the right way up, whether there is a middle one or not', () => {
  const three = new Uint8Array([1, 2, 3, 4, 5, 6]);
  topDown(three, 2);
  assert.deepEqual([...three], [5, 6, 3, 4, 1, 2]);
  const four = new Uint8Array([1, 2, 3, 4]);
  topDown(four, 1);
  assert.deepEqual([...four], [4, 3, 2, 1]);
});

test('only so many pieces of work go on at once, in order, and one that fails gives up its place', async () => {
  const inTurn = gate(2);
  const begun: number[] = [];
  const ends: (() => void)[] = [];
  const work = (n: number) => inTurn(() => { begun.push(n); return new Promise<number>((ok, no) => { ends[n] = () => (n === 1 ? no(new Error('one')) : ok(n)); }); });
  const all = [0, 1, 2, 3].map(work);
  const settle = () => new Promise((ok) => { setTimeout(ok, 0); });
  await settle();
  assert.deepEqual(begun, [0, 1]);
  ends[1]();
  await assert.rejects(all[1], { message: 'one' });
  await settle();
  assert.deepEqual(begun, [0, 1, 2]);
  ends[0](); ends[2]();
  await settle();
  assert.deepEqual(begun, [0, 1, 2, 3]);
  ends[3]();
  assert.deepEqual(await Promise.all([all[0], all[2], all[3]]), [0, 2, 3]);
  assert.equal(await inTurn(async () => 'free again'), 'free again');
});

test('what couldn’t be had is asked for again less and less often, but at least once a minute', () => {
  assert.deepEqual([0, 1, 2, 3, 9].map(nextTry), [10, 20, 40, 60, 60]);
});
