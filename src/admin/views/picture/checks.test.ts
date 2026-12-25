// The picture editor's checks as you type: one a box, a moment after the typing stops, newest answer only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHECK_DELAY, STORY, createChecks, updateKey, updateOf, type Checked } from './checks.ts';

interface Asked { text: string; marks?: readonly unknown[]; answer(out: Checked): void; fail(): void }
interface Timer { run(): void; ms: number; cleared: boolean }

/** A page made of plain values, with every answer held until the test gives it. */
function page(boxes: Record<string, string | null> = { story: 'One.' }) {
  const asked: Asked[] = [];
  const timers: Timer[] = [];
  const log: string[] = [];
  let changed = 0;
  let marks: readonly unknown[] | undefined;
  const checks = createChecks({
    read: (key) => (boxes[key] == null ? null : { text: boxes[key]!, ...(key === STORY && marks ? { marks } : {}) }),
    check: (text, m) => new Promise((ok, no) => { asked.push({ text, marks: m, answer: ok, fail: () => no(new Error('offline')) }); }),
    done: (key, out) => { log.push(`${key}: ${out.problems.length} problems`); },
    failed: (key) => { log.push(`${key}: no answer`); },
    changed: () => { changed++; },
    setTimeout: (run, ms) => { timers.push({ run, ms, cleared: false }); return timers.length - 1; },
    clearTimeout: (id) => { timers[id as number].cleared = true; },
  });
  /** Lets the timers that are due go off. */
  const tick = () => { for (const t of timers.splice(0)) if (!t.cleared) t.run(); };
  return { boxes, checks, asked, timers, log, tick, changes: () => changed, mark: (m: readonly unknown[]) => { marks = m; } };
}
const settle = () => new Promise<void>((r) => setImmediate(r));
const fine: Checked = { problems: [], html: '<p>One.</p>' };
const bad: Checked = { problems: [{ line: 1, message: 'x' }], html: null };

test('a box is checked a moment after the typing stops, and a save waits from the first keystroke', async () => {
  const p = page();
  assert.equal(p.checks.busy(), false);
  p.checks.schedule(STORY);
  assert.equal(p.checks.busy(), true);
  assert.equal(p.changes(), 1);
  assert.equal(p.timers[0].ms, CHECK_DELAY);
  assert.equal(CHECK_DELAY, 450);
  assert.equal(p.asked.length, 0);
  p.tick();
  assert.equal(p.asked.length, 1);
  assert.equal(p.checks.busy(), true); // out, not answered
  p.asked[0].answer(fine);
  await settle();
  assert.deepEqual(p.log, ['story: 0 problems']);
  assert.equal(p.checks.busy(), false);
  assert.equal(p.changes(), 3); // scheduled, started, answered
});

test('typing again puts the check off, and it is made with what the box holds by then', () => {
  const p = page();
  p.checks.schedule(STORY);
  p.boxes.story = 'One. Two.';
  p.checks.schedule(STORY);
  assert.equal(p.timers[0].cleared, true);
  p.tick();
  assert.equal(p.asked.length, 1);
  assert.equal(p.asked[0].text, 'One. Two.');
});

test('an older answer is dropped when a newer check of the same box has started', async () => {
  const p = page();
  p.checks.schedule(STORY);
  p.tick();
  p.boxes.story = 'One. {';
  p.checks.schedule(STORY);
  p.tick();
  assert.equal(p.asked.length, 2);
  p.asked[1].answer(bad);
  await settle();
  assert.equal(p.checks.busy(), true); // the first is still out
  p.asked[0].answer(fine);
  await settle();
  assert.deepEqual(p.log, ['story: 1 problems']);
  assert.equal(p.checks.busy(), false);
});

test('an older check that fails says nothing once a newer one has started; the newest failing does', async () => {
  const p = page();
  p.checks.schedule(STORY);
  p.tick();
  p.checks.schedule(STORY);
  p.tick();
  p.asked[0].fail();
  await settle();
  assert.deepEqual(p.log, []);
  p.asked[1].fail();
  await settle();
  assert.deepEqual(p.log, ['story: no answer']);
  assert.equal(p.checks.busy(), false);
});

test('each box has its own check: an update does not put the story off', async () => {
  const p = page({ story: 'One.', u1: 'Later.', u2: 'Later still.' });
  p.checks.schedule(STORY);
  p.checks.schedule(updateKey(1));
  p.checks.schedule(updateKey(2));
  assert.deepEqual(p.timers.map((t) => t.cleared), [false, false, false]);
  p.tick();
  assert.deepEqual(p.asked.map((a) => a.text), ['One.', 'Later.', 'Later still.']);
  p.asked[1].answer(bad);
  p.asked[0].answer(fine);
  p.asked[2].fail();
  await settle();
  assert.deepEqual(p.log, ['u1: 1 problems', 'story: 0 problems', 'u2: no answer']);
  assert.equal(p.checks.busy(), false);
});

test('an update taken off the list is not checked, and a save stops waiting for it', () => {
  const p = page({ story: 'One.', u1: 'Later.' });
  p.checks.schedule(updateKey(1));
  p.boxes.u1 = null;
  p.checks.drop(updateKey(1));
  assert.equal(p.checks.busy(), false);
  p.tick();
  assert.equal(p.asked.length, 0);
  // Dropping a box that had nothing waiting is nothing.
  p.checks.drop(updateKey(7));
  assert.equal(p.checks.busy(), false);
});

test('a box that is gone by the time its check comes round is passed over', () => {
  const p = page({ story: 'One.', u1: 'Later.' });
  p.checks.schedule(updateKey(1));
  p.boxes.u1 = null;
  p.tick();
  assert.equal(p.asked.length, 0);
  assert.equal(p.checks.busy(), false);
});

test('the grammar check asks for a fresh preview at once, with its underlines, in place of the check that was waiting', async () => {
  const p = page();
  p.checks.schedule(STORY);
  p.mark([[0, 3, 1, 'spelling']]);
  p.checks.now(STORY);
  assert.equal(p.timers[0].cleared, true);
  assert.equal(p.asked.length, 1);
  assert.deepEqual(p.asked[0].marks, [[0, 3, 1, 'spelling']]);
  p.tick();
  assert.equal(p.asked.length, 1); // the waiting one is not made as well
  p.asked[0].answer(fine);
  await settle();
  assert.deepEqual(p.log, ['story: 0 problems']);
  assert.equal(p.checks.busy(), false);
});

test('when the page goes, the checks still waiting are not made', () => {
  const p = page({ story: 'One.', u1: 'Later.' });
  p.checks.schedule(STORY);
  p.checks.schedule(updateKey(1));
  p.checks.stop();
  assert.equal(p.checks.busy(), false);
  p.tick();
  assert.equal(p.asked.length, 0);
});

test('a key says which box it is for', () => {
  assert.equal(updateKey(12), 'u12');
  assert.equal(updateOf('u12'), 12);
  assert.equal(updateOf(STORY), null);
  assert.equal(updateOf('u'), null);
});
