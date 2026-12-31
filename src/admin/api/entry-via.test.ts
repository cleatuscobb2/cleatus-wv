/**
 * The stops on the way to an entry's place, through the hosted admin's own save: written with an old
 * entry or a new one, left alone by a page that doesn't know of them, taken off, and kept from home.
 * GitHub and the counter store are pretend; nothing leaves this machine.
 */
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';

process.env.ADMIN_HOSTED = '1';
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-0123';
process.env.ADMIN_EMAILS = 'someone@example.com';
process.env.KV_REST_API_URL = 'https://kv.example';
process.env.KV_REST_API_TOKEN = 'x';
process.env.GITHUB_TOKEN = 'x';
process.env.GITHUB_REPO = 'someone/somewhere';
// A made-up home in the middle of Kansas, a long way from anyone.
process.env.HOME_ZONES = '38.5,-98.5,30';

const { save, create } = await import('./entry.ts');
const { sessionCookie } = await import('../session.ts');
const { versionOf } = await import('../store/types.ts');

const cookie = sessionCookie('someone@example.com').split(';')[0];
const ENTRY = 'src/content/entries/some-trip/a-day.mdx';
const TRIP = 'src/content/trips/some-trip.mdx';
const tripText = ['---', 'title: "Some trip"', 'countries: ["VN"]', '---', ''].join('\n');
const PLACE = 'location: {"name":"Hoi An","lat":15.88,"lng":108.32}';
const STOPS = [
  { name: 'Phu Quoc', lat: 10.17, lng: 103.99, by: 'plane' },
  { name: 'Da Nang', lat: 16.04, lng: 108.2, by: 'plane' },
];
const VIA = `via: ${JSON.stringify(STOPS)}`;
const textWith = (...lines: string[]) => [
  '---', 'title: "A day"', 'trip: "some-trip"', 'day: null', 'date: 2026-12-30', 'authors: ["beth"]', 'tags: []',
  'people: []', 'bethCried: false', ...lines, 'draft: false', '---', '', 'We flew.', '',
].join('\n');

let entry = '';
let trees: { path: string; content?: string }[][] = [];
beforeEach(() => { entry = textWith(PLACE); trees = []; });
const real = globalThis.fetch;
after(() => { globalThis.fetch = real; });
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const say = (v: unknown) => new Response(JSON.stringify(v), { status: 200 });
  if (url.host === 'kv.example') return say([{ result: 'OK' }, { result: 1 }]);
  assert.equal(url.host, 'api.github.com');
  if (url.pathname === '/graphql') {
    const entries = [[ENTRY, entry], [TRIP, tripText]]
      .filter(([path]) => path.startsWith(`${body.variables.path}/`)).map(([path, text]) => ({ path, object: { text } }));
    return say({ data: { repository: { ref: { target: { oid: 'tip', file: { object: { entries } } } } } } });
  }
  if (url.pathname.includes('/contents/')) return say([]);
  if (url.pathname.endsWith('/git/trees')) { trees.push(body.tree); return say({ sha: 'tree' }); }
  if (url.pathname.endsWith('/git/commits')) return say({ sha: 'c0ffee0123' });
  if (url.pathname.includes('/git/commits/')) return say({ tree: { sha: 'base' } });
  if (url.pathname.includes('/git/refs/')) return say({});
  return say({ object: { sha: 'tip' } });
}) as typeof fetch;

const ask = async (route: unknown, path: string, body: unknown) => {
  const request = new Request(`https://example.com${path}`, {
    method: 'POST', body: JSON.stringify(body), headers: { origin: 'https://example.com', 'x-cleatus-admin': '1', cookie },
  });
  const res = await (route as (c: unknown) => Promise<Response>)({ request });
  return { status: res.status, body: await res.json() };
};
const put = (over: Record<string, unknown>) =>
  ask(save, '/api/admin/entry', { path: ENTRY, version: versionOf(entry), title: 'A day', body: 'We flew.\n', ...over });
const found = STOPS.map((s) => ({ ...s, source: 'found' }));

test('stops on the way are saved under the place, with the last leg after them', async () => {
  const out = await put({ via: found, arrivedBy: 'car' });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.equal(trees[0][0].content, textWith(PLACE, VIA, 'arrivedBy: "car"'));
});

test('a new entry can have them from the start', async () => {
  const out = await ask(create, '/api/admin/new', {
    trip: 'some-trip', slug: 'another-day', title: 'Another day', date: '2026-12-30', day: null, authors: ['beth'], draft: false, body: 'We flew.\n',
    location: { name: 'Hoi An', lat: 15.88, lng: 108.32, source: 'found' }, via: found, arrivedBy: 'car',
  });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.ok(trees[0][0].content!.includes(`\n${PLACE}\n${VIA}\narrivedBy: "car"\ndraft: false\n`), trees[0][0].content);
});

test('a page that doesn’t send them leaves them be; one that sends none takes them off', async () => {
  entry = textWith(PLACE, VIA, 'arrivedBy: "car"');
  assert.equal((await put({ title: 'A long day', arrivedBy: 'car' })).status, 200);
  assert.ok(trees[0][0].content!.includes(`\n${VIA}\n`));
  assert.equal((await put({ via: [], arrivedBy: 'car' })).status, 200);
  assert.equal(trees[1][0].content, textWith(PLACE, 'arrivedBy: "car"'));
});

test('stops written by hand in a form the page can’t read are never lost to a save', async () => {
  entry = textWith(PLACE, 'via:', '  - name: Phu Quoc', '    lat: 10.17', '    lng: 103.99');
  const out = await put({ title: 'A long day', via: [] });
  assert.equal(out.status, 400, JSON.stringify(out.body));
  assert.match(String(out.body.error), /written by hand/);
  assert.deepEqual(trees, []);
});

test('a stop near home is refused, and nothing is saved', async () => {
  for (const stop of [
    { name: 'The airport', lat: 38.6, lng: -98.4, by: 'plane', source: 'found' },
    { name: '38.6, -98.4', lat: 10.17, lng: 103.99, by: 'plane', source: 'typed' },
  ]) {
    const out = await put({ via: [found[0], stop] });
    assert.equal(out.status, 400, JSON.stringify(out.body));
    assert.doesNotMatch(String(out.body.error), /38|98/);
  }
  // Nor by way of a stop with no position, which could not be drawn.
  assert.equal((await put({ via: [{ name: 'Phu Quoc', by: 'plane' }] })).status, 422);
  assert.deepEqual(trees, []);
});
