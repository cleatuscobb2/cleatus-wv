/** Run with: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, SHAPES } from '../../reel.ts';
import { needsMore, rowsOf, setWords } from './lettering.ts';

/** Every letter 0.7 as wide as it is high, which is about what the wide letters are. */
const measure = (s: string) => s.length * 0.7;
const room = { width: 1152, lines: 3, ideal: 104 };

test('a short title is one line at full size, and a longer one takes more lines before it shrinks', () => {
  assert.deepEqual(setWords('Vietnam', room, measure), { size: 104, lines: ['Vietnam'] });
  assert.deepEqual(setWords('Vietnam! Here we ngo!', room, measure), { size: 104, lines: ['Vietnam!', 'Here we ngo!'] });
  const long = setWords('Pakistan, K2 base camp and a long way home through Asia', room, measure);
  assert.equal(long.lines.length, 3);
  assert.equal(long.lines.join(' '), 'Pakistan, K2 base camp and a long way home through Asia');
  assert.ok(long.size < 104 && long.lines.every((l) => measure(l) * long.size <= room.width));
});

test('a line a little too long shrinks a little, and one word too long shrinks until it fits', () => {
  assert.deepEqual(setWords('Grand Teton again', room, measure).lines, ['Grand Teton again']);
  const one = setWords('Llanfairpwllgwyngyllgogerychwyrndrobwll', room, measure);
  assert.equal(one.lines.length, 1);
  assert.ok(one.size > 0 && measure(one.lines[0]) * one.size <= room.width);
  assert.deepEqual(setWords('', room, measure).lines, []);
});

test('whatever the words, they stay inside the edges of both shapes, one line under another', () => {
  const longest = (n: number) => 'Wadi Rum and '.repeat(9).slice(0, n).trim();
  for (const screen of [SHAPES.tall, SHAPES.wide]) for (const w of [
    { text: longest(LIMITS.title), small: '', big: true }, { text: longest(LIMITS.words), small: 'x'.repeat(LIMITS.small), big: false },
    { text: 'Hanoi', small: '', big: false }, { text: '', small: '25 Dec', big: false },
  ]) {
    const rows = rowsOf(w, screen, measure);
    assert.ok(rows.length);
    rows.forEach((r, i) => {
      assert.ok(r.x >= 40 && r.y <= screen.h - 50 && r.y - r.size > screen.h * 0.3, JSON.stringify(r));
      assert.ok(r.x + (r.small ? r.text.length * 0.62 : measure(r.text)) * r.size <= screen.w - 40);
      if (i) assert.ok(r.y - rows[i - 1].y >= r.size * 0.9);
    });
  }
});

test('the words stay clear of the Pause button, on every screen a cut is shown on', () => {
  const wordy = 'Wadi Rum and '.repeat(9);
  for (const [screen, pages] of [[SHAPES.tall, [320, 360, 390, 430, 699]], [SHAPES.wide, [667, 768, 844, 1024, 1440]]] as const) for (const page of pages) {
    const dot = screen.w / page; // the button's size is in the page's dots, and the words are in the film's
    const button = { left: screen.w - 116 * dot, top: screen.h - 60 * dot };
    for (const text of ['Hanoi', 'Hanoi by the sea and back', wordy.slice(0, LIMITS.words), wordy.slice(0, LIMITS.title)]) for (const big of [true, false]) for (const small of ['', '25 December 2026']) {
      for (const r of rowsOf({ text, small, big }, screen, measure)) {
        const right = r.x + (r.small ? r.text.length * 0.62 : measure(r.text)) * r.size;
        const foot = r.y + r.size * 0.1;
        assert.ok(right <= button.left || foot <= button.top, `${page}: ${JSON.stringify(r)}`);
      }
    }
  }
});

test('the further letters are only fetched for words that have them', () => {
  for (const plain of ['Hanoi', 'Hà Nam', 'São Paulo, Zürich – “café” €5 & 10°', '25 Dec']) assert.equal(needsMore(plain), false, plain);
  for (const more of ['Hà Nội', 'Phở', 'Đà Nẵng', 'Łódź', 'İstanbul']) assert.equal(needsMore(more), true, more);
});
