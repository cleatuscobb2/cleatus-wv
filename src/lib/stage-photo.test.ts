import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stagePick, type Shot } from './stage-photo.ts';

const shot = (src: string, w: number, h: number, date = '2026-12-24'): Shot => ({ src, w, h, date });

test('a cover someone chose is the one shown, when it is large enough', () => {
  const hero = shot('cover', 1200, 800);
  assert.equal(stagePick(hero, [shot('huge', 4000, 3000, '2026-12-30')]), 'cover');
});

test('with no cover, the newest day with a wide, sharp photograph is shown', () => {
  const shots = [
    shot('taipei', 2500, 1408, '2026-12-24'),
    shot('terraces', 2000, 1100, '2026-12-28'),
    shot('hanoi', 2500, 1377, '2026-12-25'),
  ];
  assert.equal(stagePick(null, shots), 'terraces');
});

test('a newest photograph that is tall or small is passed over for the day before it', () => {
  const shots = [
    shot('street', 2500, 1408, '2026-12-26'),
    shot('tall', 1400, 2400, '2026-12-27'),
    shot('small', 640, 400, '2026-12-28'),
  ];
  assert.equal(stagePick(null, shots), 'street');
});

test('with nothing wide and sharp, the largest there is', () => {
  assert.equal(stagePick(null, [shot('small', 640, 400), shot('tall', 1400, 2400)]), 'tall');
  assert.equal(stagePick(null, []), null);
});

test('a cover too small for the frame gives way only to something clearly larger', () => {
  const thumb = shot('thumb', 180, 120);
  assert.equal(stagePick(thumb, [shot('old', 900, 600, '2009-06-01'), shot('new', 300, 200, '2009-06-09')]), 'old');
  assert.equal(stagePick(shot('ok', 900, 600), [shot('same', 920, 600)]), 'ok');
  assert.equal(stagePick(thumb, []), 'thumb');
});
