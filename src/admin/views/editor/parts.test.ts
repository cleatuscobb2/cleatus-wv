// The editors' shared helpers that are not the Where rules: the review's diff, photo order and upload, the town lookup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diffBlocks, grammarNudge, lineRange, norm } from './diff.ts';
import { byCapture, isPhotoFile, photoSent, sendPhoto } from './photos.ts';
import { townOf } from './place-name.ts';

// ---- diff ----------------------------------------------------------------------------------

test('norm: one kind of line ending, no trailing space, one newline at the end', () => {
  assert.equal(norm('a\r\nb  \n\n\n'), 'a\nb\n');
  assert.equal(norm(''), '\n');
  assert.equal(norm('same'), norm('same\n'));
});

test('an edited line is marked word by word, with unchanged lines round it for context', () => {
  const blocks = diffBlocks('one\ntwo words here\nthree\n', 'one\ntwo new words here\nthree\n');
  assert.deepEqual(blocks.map((b) => b.kind), ['context', 'edit', 'context']);
  assert.deepEqual(blocks[0], { kind: 'context', lines: ['one'] });
  const edit = blocks[1];
  assert.ok(edit.kind === 'edit');
  assert.deepEqual(edit.words.filter((w) => w.added).map((w) => w.text.trim()), ['new']);
  assert.equal(edit.words.filter((w) => w.removed).length, 0);
  assert.equal(edit.words.map((w) => (w.removed ? '' : w.text)).join(''), 'two new words here\n');
});

test('lines only added or only removed are whole blocks', () => {
  assert.deepEqual(diffBlocks('a\n', 'a\nb\n'), [{ kind: 'context', lines: ['a'] }, { kind: 'added', text: 'b\n' }]);
  assert.deepEqual(diffBlocks('a\nb\n', 'a\n'), [{ kind: 'context', lines: ['a'] }, { kind: 'removed', text: 'b\n' }]);
});

test('a long unchanged stretch keeps two lines either side of a change and counts the rest', () => {
  const lines = Array.from({ length: 16 }, (_, i) => `line ${i + 1}`);
  const before = lines.join('\n');
  const after = [...lines.slice(0, 7), 'line eight, changed', ...lines.slice(8)].join('\n');
  const blocks = diffBlocks(before, after);
  assert.deepEqual(blocks.map((b) => b.kind), ['gap', 'context', 'edit', 'context', 'gap']);
  // At the very start there is nothing before to give context to, so only the tail is kept; the same at the end.
  assert.deepEqual(blocks[0], { kind: 'gap', count: 5 });
  assert.deepEqual(blocks[1], { kind: 'context', lines: ['line 6', 'line 7'] });
  assert.deepEqual(blocks[3], { kind: 'context', lines: ['line 9', 'line 10'] });
  assert.deepEqual(blocks[4], { kind: 'gap', count: 6 });
  // Five unchanged lines or fewer are simply shown.
  assert.deepEqual(diffBlocks('a\nb\nc\nd\ne\nold', 'a\nb\nc\nd\ne\nnew')[0], { kind: 'context', lines: ['a', 'b', 'c', 'd', 'e'] });
});

test('a blank unchanged line is kept as an empty line, and text that only differs in its ending has no changes', () => {
  assert.deepEqual(diffBlocks('a\n\nb', 'a\n\nb\n'), [{ kind: 'context', lines: ['a', '', 'b'] }]);
  assert.deepEqual(diffBlocks('a\r\nb', 'a\nb   \n'), [{ kind: 'context', lines: ['a', 'b'] }]);
});

test('the grammar nudge says where the check stands, and offers a way on unless all is done', () => {
  assert.deepEqual(grammarNudge({ checked: 'fresh', open: 0 }), { text: 'Grammar checked.', action: null });
  assert.deepEqual(grammarNudge({ checked: 'never', open: 0 }), { text: 'The grammar hasn’t been checked.', action: 'Check it first' });
  assert.deepEqual(grammarNudge({ checked: 'stale', open: 2 }), { text: 'The text has changed since the grammar was checked.', action: 'Check it first' });
  assert.deepEqual(grammarNudge({ checked: 'fresh', open: 1 }), { text: '1 grammar suggestion is still open.', action: 'Look at them' });
  assert.deepEqual(grammarNudge({ checked: 'fresh', open: 3 }), { text: '3 grammar suggestions are still open.', action: 'Look at them' });
});

test('lineRange: where a line starts and ends in a text', () => {
  const text = 'first\nsecond line\n\nfourth';
  assert.deepEqual(lineRange(text, 1), { start: 0, end: 5 });
  assert.deepEqual(lineRange(text, 2), { start: 6, end: 17 });
  assert.deepEqual(lineRange(text, 3), { start: 18, end: 18 });
  assert.deepEqual(lineRange(text, 4), { start: 19, end: 25 });
  assert.deepEqual(lineRange(text, 9), { start: 26, end: 26 }); // past the end: the cursor goes to the end
});

// ---- photographs ----------------------------------------------------------------------------

const file = (name: string, lastModified: number, type = 'image/jpeg') => ({ name, lastModified, type }) as File;

test('photographs go in the order they were taken; the file date stands in where the camera kept none', async () => {
  const taken: Record<string, number | null> = { 'c.jpg': 300, 'a.jpg': null, 'b.jpg': 100 };
  const out = await byCapture(
    [file('c.jpg', 1), file('a.jpg', 200), file('b.jpg', 999)],
    async (f) => ({ taken: taken[f.name] }),
  );
  assert.deepEqual(out.map((t) => t.file.name), ['b.jpg', 'a.jpg', 'c.jpg']);
  assert.deepEqual(out[0].facts, { taken: 100 });
});

test('a dropped file is a photograph by its type, or by a HEIC name with no type', () => {
  assert.equal(isPhotoFile({ type: 'image/png', name: 'x' }), true);
  assert.equal(isPhotoFile({ type: '', name: 'IMG_0001.HEIC' }), true);
  assert.equal(isPhotoFile({ type: '', name: 'IMG_0001.heif' }), true);
  assert.equal(isPhotoFile({ type: 'application/pdf', name: 'notes.pdf' }), false);
  assert.equal(isPhotoFile({ type: '', name: 'heic-notes.txt' }), false);
});

test('a photograph is sent as the raw JPEG with the header the guard asks for', async () => {
  const seen: { url: string; init?: RequestInit }[] = [];
  const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
  const out = await sendPhoto(jpeg, async (url, init) => {
    seen.push({ url, init });
    return new Response(JSON.stringify({ token: 't1', width: 4, height: 3, bytes: 2048 }), { status: 200 });
  });
  assert.deepEqual(out, { token: 't1', width: 4, height: 3, bytes: 2048 });
  assert.equal(seen.length, 1);
  assert.equal(seen[0].url, '/api/admin/photo');
  assert.equal(seen[0].init?.method, 'POST');
  assert.deepEqual(seen[0].init?.headers, { 'content-type': 'image/jpeg', 'x-cleatus-admin': '1' });
  assert.equal(seen[0].init?.body, jpeg);
});

test('a photograph the server will not take fails with the server\'s words; no answer at all says so', async () => {
  const jpeg = new Blob(['x']);
  await assert.rejects(
    sendPhoto(jpeg, async () => new Response(JSON.stringify({ error: 'that photograph is too large even after shrinking' }), { status: 413 })),
    { message: 'that photograph is too large even after shrinking' },
  );
  await assert.rejects(sendPhoto(jpeg, async () => new Response('<html>', { status: 502 })), { message: 'the site didn’t take it — try adding it again' });
  // The guard's answer once the sign-in has run out.
  await assert.rejects(sendPhoto(jpeg, async () => new Response('Not found', { status: 404 })), { message: 'you’ve been signed out: sign in again in another tab, then add it again' });
  // A good answer that was cut off on the way is not a photograph the site is holding.
  await assert.rejects(sendPhoto(jpeg, async () => new Response('{"tok')), { message: 'the site didn’t take it — try adding it again' });
  await assert.rejects(sendPhoto(jpeg, async () => { throw new TypeError('Failed to fetch'); }), { message: 'couldn\'t reach the site (check the connection)' });
});

test('a save sends a photograph\'s position and time only when the camera recorded where it was', () => {
  assert.deepEqual(photoSent('/photos/t/s/01-a.jpg', 'tok', { taken: 1_700_000_000_000 }), { src: '/photos/t/s/01-a.jpg', token: 'tok' });
  assert.deepEqual(photoSent('/photos/t/s/01-a.jpg', 'tok', { taken: null, lat: 21.0285, lng: 105.8542 }), {
    src: '/photos/t/s/01-a.jpg', token: 'tok', lat: 21.0285, lng: 105.8542,
  });
  assert.deepEqual(photoSent('/photos/t/s/01-a.jpg', 'tok', { taken: 1_700_000_000_000, lat: 21.0285, lng: 105.8542 }), {
    src: '/photos/t/s/01-a.jpg', token: 'tok', lat: 21.0285, lng: 105.8542, taken: '2023-11-14T22:13:20.000Z',
  });
});

// ---- the town for a position -------------------------------------------------------------------

test('the town comes before the street corner, and before anything larger', () => {
  assert.equal(townOf({ name: 'Hoan Kiem Lake', address: { city: 'Hanoi', suburb: 'Hoan Kiem', state: 'Hanoi' } }), 'Hanoi');
  assert.equal(townOf({ name: 'A cafe', address: { town: 'Sa Pa', county: 'Lao Cai' } }), 'Sa Pa');
  assert.equal(townOf({ name: 'A bridge', address: { village: 'Ta Van', hamlet: 'Lower Ta Van' } }), 'Ta Van');
  assert.equal(townOf({ name: 'Concordia', address: { state: 'Gilgit-Baltistan' } }), 'Concordia');
  assert.equal(townOf({ address: { county: 'Lao Cai', state: 'North' } }), 'Lao Cai');
  assert.equal(townOf({ display_name: 'Somewhere, Far, Away' }), 'Somewhere');
  assert.equal(townOf({}), null);
});
