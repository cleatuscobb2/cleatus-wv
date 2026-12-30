import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repliesUnder, threads, type Threaded } from './threads.ts';

const c = (id: string, at: number, replyTo?: string): Threaded => ({ id, at, ...(replyTo ? { replyTo } : {}) });
/** "a(b c>b)": a's thread, with b, and c answering b. */
const drawn = (all: Threaded[]) => threads(all)
  .map((t) => t.first.id + (t.replies.length ? `(${t.replies.map((r) => r.reply.id + (r.to ? `>${r.to.id}` : '')).join(' ')})` : '')).join(' ');

test('a reply sits under the comment it answers, however late it came', () => {
  assert.equal(drawn([c('a', 1), c('b', 2), c('r', 9, 'a')]), 'a(r) b');
  assert.equal(drawn([]), '');
});

test('comments and replies each read oldest first, whatever order the files are in', () => {
  assert.equal(drawn([c('s', 5, 'a'), c('b', 3), c('r', 4, 'a'), c('a', 1)]), 'a(r s) b');
});

test('a reply to a reply stays in the thread, and says whom it answers', () => {
  assert.equal(drawn([c('a', 1), c('r', 2, 'a'), c('s', 3, 'r'), c('t', 4, 's'), c('u', 5, 'a')]), 'a(r s>r t>s u)');
});

test('a reply whose comment is gone stands on its own, and keeps its own replies', () => {
  assert.equal(drawn([c('r', 2, 'gone'), c('s', 3, 'r')]), 'r(s)');
});

test('files that answer themselves or each other lose nobody', () => {
  const ids = (all: Threaded[]) => threads(all).flatMap((t) => [t.first.id, ...t.replies.map((r) => r.reply.id)]).sort();
  assert.deepEqual(ids([c('a', 1, 'a')]), ['a']);
  assert.deepEqual(ids([c('a', 1, 'b'), c('b', 2, 'a'), c('d', 3, 'a')]), ['a', 'b', 'd']);
});

test('everything under a comment, for taking it down', () => {
  const all = [c('a', 1), c('r', 2, 'a'), c('s', 3, 'r'), c('b', 4), c('t', 5, 'b')];
  assert.deepEqual(repliesUnder('a', all).map((x) => x.id), ['r', 's']);
  assert.deepEqual(repliesUnder('s', all), []);
  assert.deepEqual(repliesUnder('a', [c('a', 1, 'b'), c('b', 2, 'a')]).map((x) => x.id), ['b']);
});
