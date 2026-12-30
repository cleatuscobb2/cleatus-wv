import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftsFor } from './drafts.ts';

function shelf() {
  const held = new Map<string, string>();
  return { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => { held.set(k, v); }, removeItem: (k: string) => { held.delete(k); } };
}
const full = () => { throw new Error('QuotaExceededError'); };

test('what is put by outlives its tab', () => {
  const browser = shelf();
  assert.equal(draftsFor('reel:x', shelf, () => browser).put('a plan'), true);
  assert.equal(draftsFor('reel:x', shelf, () => browser).read(), 'a plan');
});

test('the same trip open twice: neither tab loses what it made, and neither clears the other’s', () => {
  const browser = shelf(); const one = shelf(); const two = shelf();
  const a = draftsFor('reel:x', () => one, () => browser);
  const b = draftsFor('reel:x', () => two, () => browser);
  a.put('from A');
  b.put('from B');
  assert.equal(draftsFor('reel:x', () => one, () => browser).read(), 'from A', 'A is reloaded');
  a.forget(); // A is published
  assert.equal(browser.getItem('reel:x'), 'from B');
  a.put('A again');
  b.forget(); // B's is typed back to what it was
  assert.equal(browser.getItem('reel:x'), 'A again');
  assert.equal(b.read(), 'A again');
  b.forget(); // found there, looked at, and not wanted
  assert.equal(browser.getItem('reel:x'), null);
  assert.equal(one.getItem('reel:x'), 'A again');
});

test('a browser that keeps nothing says so, and one place is enough', () => {
  const none = draftsFor('reel:x', full, full);
  assert.equal(none.read(), null);
  assert.equal(none.put('a plan'), false);
  none.forget();
  const tab = shelf();
  const half = draftsFor('reel:x', () => tab, () => ({ ...shelf(), setItem: full }));
  assert.equal(half.put('a plan'), true);
  assert.equal(half.read(), 'a plan');
});
