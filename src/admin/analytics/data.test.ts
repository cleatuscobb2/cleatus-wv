import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { apiSource, loadMessage, makeGate, NO_SERIES } from './data.ts';

const g = globalThis as unknown as { __anFirst?: { days: number; res: Promise<Response> } };
afterEach(() => { delete g.__anFirst; });

function recorder(make: () => Response = () => Response.json({})) {
  const urls: string[] = [];
  const fetcher = (async (u: string) => { urls.push(String(u)); return make(); }) as unknown as typeof fetch;
  return { urls, fetcher };
}

test('apiSource builds the four URLs', async () => {
  const { urls, fetcher } = recorder();
  const s = apiSource(fetcher);
  await s.overview(30);
  await s.page('/k2/day-9/', 7);
  await s.series({ kind: 'source', key: '(direct)' }, 90).catch(() => {}); // {} is no series; only the URL matters here
  await s.vercel(365);
  assert.deepEqual(urls, [
    '/api/admin/analytics?days=30',
    '/api/admin/analytics?days=7&path=%2Fk2%2Fday-9%2F',
    '/api/admin/analytics?days=90&series=source&key=(direct)',
    '/api/admin/analytics?days=365&vercel=1',
  ]);
});

test('apiSource explains a plain-text 404', async () => {
  const { fetcher } = recorder(() => new Response('Not found', { status: 404 }));
  await assert.rejects(apiSource(fetcher).overview(30), { message: "Couldn't read the numbers (404). If you've been signed out, sign in again." });
});

test("apiSource passes on the server's error", async () => {
  const { fetcher } = recorder(() => Response.json({ error: 'Upstash 500: down' }, { status: 500 }));
  await assert.rejects(apiSource(fetcher).overview(30), { message: 'Upstash 500: down' });
});

test('apiSource uses the early fetch once, for the same period', async () => {
  const { urls, fetcher } = recorder();
  g.__anFirst = { days: 30, res: Promise.resolve(Response.json({ views: 5 })) };
  const s = apiSource(fetcher);
  const first = await s.overview(30);
  assert.equal(urls.length, 0);
  assert.equal((first as unknown as { views: number }).views, 5);
  await s.overview(30);
  assert.equal(urls.length, 1);

  g.__anFirst = { days: 7, res: Promise.resolve(Response.json({})) };
  await s.overview(30);
  assert.equal(urls.length, 2);
  assert.equal(g.__anFirst, undefined);
});

test('makeGate keeps only the latest request', () => {
  const gate = makeGate();
  assert.equal(gate.next(), 1);
  assert.equal(gate.next(), 2);
  assert.equal(gate.current(1), false);
  assert.equal(gate.current(2), true);
});

test('apiSource reads a 400 for a series as "no series for this"', async () => {
  const { fetcher } = recorder(() => Response.json({ error: 'not a series' }, { status: 400 }));
  await assert.rejects(apiSource(fetcher).series({ kind: 'page', key: '/x/' }, 30), { message: NO_SERIES });
});

test('apiSource keeps the asked key when the server answers with its cleaned form', async () => {
  const { fetcher } = recorder(() => Response.json({ kind: 'page', key: '/k2/day-9/', days: [], views: 0, prevViews: 0 }));
  const s = await apiSource(fetcher).series({ kind: 'page', key: '/k2/day-9/' }, 30);
  assert.equal(s.key, '/k2/day-9/');
  const { fetcher: other } = recorder(() => Response.json({ kind: 'country', key: 'FR', days: [], views: 0, prevViews: 0 }));
  await assert.rejects(apiSource(other).series({ kind: 'page', key: '/k2/day-9/' }, 30), { message: NO_SERIES });
});

test('loadMessage says a network failure plainly and passes other errors on', () => {
  assert.equal(loadMessage(new TypeError('Load failed')), "The numbers didn't load. Check the connection and try again.");
  assert.equal(loadMessage(new Error('Upstash 500: down')), 'Upstash 500: down');
  assert.equal(loadMessage('x'), "Couldn't read the numbers.");
});
