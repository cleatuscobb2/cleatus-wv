import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMissingChunk, lazyNote, RELOAD, RETRY } from './lazy-note.ts';

test('isMissingChunk knows the browsers\' failed-import errors', () => {
  assert.ok(isMissingChunk(new TypeError('Failed to fetch dynamically imported module: https://x/_astro/People.abc.js')));
  assert.ok(isMissingChunk(new TypeError('Importing a module script failed.')));
  assert.ok(isMissingChunk(new TypeError('error loading dynamically imported module: https://x/a.js')));
  assert.ok(isMissingChunk(Object.assign(new Error('Loading chunk 3 failed'), { name: 'ChunkLoadError' })));
  assert.equal(isMissingChunk(new Error('Cannot read properties of undefined')), false);
  assert.equal(isMissingChunk('nope'), false);
});

test('lazyNote offers a retry first, then a reload once a missing chunk fails again', () => {
  const gone = new TypeError('Failed to fetch dynamically imported module: x');
  assert.deepEqual(lazyNote(1, gone), { text: RETRY, action: 'retry' });
  assert.deepEqual(lazyNote(2, gone), { text: RELOAD, action: 'reload' });
  assert.deepEqual(lazyNote(3, gone), { text: RELOAD, action: 'reload' });
  // Not a missing chunk: keep offering a retry.
  assert.deepEqual(lazyNote(2, new Error('boom')), { text: RETRY, action: 'retry' });
});
