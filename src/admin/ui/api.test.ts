import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { AdminError, adminPost, reasonOf } from './api.ts';

const answer = (status: number, body: unknown) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

test('a write carries the header the guard asks for, and the body as JSON', async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const out = await adminPost<{ commit: string }>('/api/admin/comments', { action: 'publish', ids: ['a'] }, {
    fetch: async (url, init) => { seen = { url, init: init! }; return answer(200, { commit: 'abc1234' }); },
  });
  assert.equal(out.commit, 'abc1234');
  assert.equal(seen!.url, '/api/admin/comments');
  assert.equal(seen!.init.method, 'POST');
  const headers = seen!.init.headers as Record<string, string>;
  assert.equal(headers['x-cleatus-admin'], '1');
  assert.equal(headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(String(seen!.init.body)), { action: 'publish', ids: ['a'] });
});

test("the server's refusal comes back as its own word, with whatever else it sent", async () => {
  const err = await adminPost('/api/admin/entry', {}, { fetch: async () => answer(409, { error: 'conflict', version: 'v2' }) })
    .then(() => null, (e) => e);
  assert.ok(err instanceof AdminError);
  assert.equal(err.status, 409);
  assert.equal(err.code, 'conflict');
  assert.equal(err.body.version, 'v2');
});

test('an error with no JSON, or no word in it, is named by its status', async () => {
  for (const body of ['<html>Bad gateway</html>', '{}', '[]', '{"error":""}', '{"error":42}']) {
    const err = await adminPost('/x', {}, { fetch: async () => answer(502, body) }).then(() => null, (e) => e);
    assert.ok(err instanceof AdminError, body);
    assert.equal(err.code, 'HTTP 502', body);
  }
});

test('a good answer that is not an object reads as empty, not as a crash', async () => {
  assert.deepEqual(await adminPost('/x', {}, { fetch: async () => answer(200, 'ok') }), {});
  assert.deepEqual(await adminPost('/x', {}, { fetch: async () => answer(200, [1, 2]) }), {});
});

test('a request that never arrived keeps what fetch threw', async () => {
  const lost = new TypeError('Failed to fetch');
  const err = await adminPost('/x', {}, { fetch: async () => { throw lost; } }).then(() => null, (e) => e);
  assert.equal(err, lost);
});

test('reasonOf: a known code in plain words, a lost connection, anything else as it is', () => {
  assert.equal(reasonOf(new AdminError(409, 'conflict'), { conflict: 'someone changed it in the meantime' }), 'someone changed it in the meantime');
  assert.equal(reasonOf(new AdminError(400, 'title is required')), 'title is required');
  assert.match(reasonOf(new TypeError('Failed to fetch')), /connection/);
  assert.equal(reasonOf(new Error('boom')), 'boom');
  assert.equal(reasonOf('nope'), 'something went wrong');
  assert.equal(reasonOf(new Error('')), 'something went wrong');
});

// What the admin shows comes from files and from readers (titles, comments, place names). It is
// drawn as text, never as HTML. The few files that must hold server-made HTML are named here,
// each for one reason; nothing else may.
const HTML_HOLDERS: Record<string, string> = {
  'src/admin/views/editor/Preview.tsx': 'the editors\' preview pane: the site\'s own rendering of the text, made on the server by renderPreview',
};
const BANNED = ['dangerouslySetInnerHTML', 'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'setHTML('];

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)],
  );
}

test('no admin view or kit file writes HTML, except the ones named for it', () => {
  const files = ['src/admin/ui', 'src/admin/views'].flatMap(walk)
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith('.test.ts'))
    .map((f) => f.replaceAll('\\', '/'));
  assert.ok(files.length > 0, 'found no files to check');
  const hits: string[] = [];
  for (const f of files) {
    if (f in HTML_HOLDERS) continue;
    const text = readFileSync(f, 'utf8');
    for (const word of BANNED) if (text.includes(word)) hits.push(`${f}: ${word}`);
  }
  assert.deepEqual(hits, []);
  for (const f of Object.keys(HTML_HOLDERS)) assert.ok(files.includes(f), `${f} is named as holding HTML but is gone`);
});
