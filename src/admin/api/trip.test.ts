/**
 * The pictures chosen for a trip's reel, through the route the trip's page saves by: kept in the
 * trip's file, held to what the trip has, and left alone by a save that says nothing of them.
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

const { POST } = await import('./trip.ts');
const { sessionCookie } = await import('../session.ts');
const { versionOf } = await import('../store/types.ts');
const { readTrip } = await import('../trip-edit.ts');
const cookie = sessionCookie('someone@example.com').split(';')[0];

const TRIP = 'src/content/trips/some-trip.mdx';
const A = '/photos/some-trip/a-day';
const src = (n: string) => `${A}/${n}.jpg`;
const names = Array.from({ length: 16 }, (_, i) => `${String(i + 1).padStart(2, '0')}-a`);
const trip = [
  '---', 'title: "Some trip"', 'shortTitle: "Some"', 'year: 2026', 'dateStart: 2026-12-23', 'dateEnd: 2026-12-27', 'countries: ["VN"]', 'regions: []',
  'summary: "A few days."', 'summaryNeedsReview: false', 'hero: null', 'stats:', '  days: 5', '  entries: 1', '  countriesCount: 1', 'handEdited: true', '---', '', 'Words.', '',
].join('\n');
const entry = (draft: boolean, photos: string[]) => [
  '---', 'title: "A day"', 'trip: "some-trip"', 'day: null', 'date: 2026-12-26', 'authors: ["andy"]', 'tags: []', 'people: []', 'bethCried: false',
  `draft: ${draft}`, '---', '', ...photos.map((p) => `<Photo src="${p}" caption="" />\n`),
].join('\n');

let texts: Record<string, string> = {};
let trees: { path: string; content?: string }[][] = [];
let messages: string[] = [];
beforeEach(() => {
  texts = {
    [TRIP]: trip,
    'src/content/entries/some-trip/a-day.mdx': entry(false, names.map(src)),
    'src/content/entries/some-trip/not-yet.mdx': entry(true, ['/photos/some-trip/not-yet/01-a.jpg']),
    'src/content/entries/other-trip/a-day.mdx': entry(false, ['/photos/other-trip/a-day/01-a.jpg']),
  };
  trees = []; messages = [];
});
const real = globalThis.fetch;
after(() => { globalThis.fetch = real; });
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const say = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (url.host === 'kv.example') return say([{ result: 'OK' }, { result: 1 }]);
  assert.equal(url.host, 'api.github.com');
  if (url.pathname === '/graphql') {
    const under = Object.entries(texts).filter(([path]) => path.startsWith(`${body.variables.path}/`)).map(([path, text]) => ({ path, object: { text } }));
    const data = (file: unknown) => ({ data: { repository: { ref: { target: { oid: 'tip', file } } } } });
    return say(under.length ? data({ object: { entries: under } }) : { ...data(null), errors: [{ type: 'NOT_FOUND', path: ['repository', 'ref', 'target', 'file'], message: 'Could not resolve file' }] });
  }
  if (url.pathname.includes('/contents/')) return say({ message: 'Not Found' }, 404);
  if (url.pathname.endsWith('/git/trees')) { trees.push(body.tree); return say({ sha: 'tree' }); }
  if (url.pathname.endsWith('/git/commits')) { messages.push(body.message); return say({ sha: 'c0ffee0123' }); }
  if (url.pathname.includes('/git/commits/')) return say({ tree: { sha: 'base' } });
  if (url.pathname.includes('/git/refs/')) return say({});
  if (url.pathname.includes('/git/ref/')) return say({ object: { sha: 'tip' } });
  throw new Error(`nobody expected ${url}`);
}) as typeof fetch;

/** The form as it is, with `over` changed. */
const save = async (over: Record<string, unknown>) => {
  const m = readTrip(texts[TRIP]);
  const edit = {
    title: m.title, shortTitle: m.shortTitle, dateStart: m.dateStart, dateEnd: m.dateEnd, countries: m.countries, regions: m.regions,
    summary: m.summary, summaryNeedsReview: m.summaryNeedsReview, hero: m.hero, startHere: m.startHere, ...over,
  };
  const request = new Request('https://example.com/api/admin/trip', {
    method: 'POST', body: JSON.stringify({ id: 'some-trip', version: versionOf(texts[TRIP]), edit }),
    headers: { origin: 'https://example.com', 'x-cleatus-admin': '1', cookie },
  });
  const res = await (POST as unknown as (c: unknown) => Promise<Response>)({ request });
  const wrote = trees.at(-1)?.find((f) => f.path === TRIP)?.content;
  if (wrote) texts[TRIP] = wrote;
  return { status: res.status, body: await res.json() };
};

test('pictures chosen for the reel are kept in the trip’s file, in the trip’s order, and nothing else in it moves', async () => {
  const out = await save({ reelPhotos: [src('09-a'), src('02-a'), src('04-a')] });
  assert.equal(out.status, 200);
  assert.deepEqual(readTrip(texts[TRIP]).reelPhotos, [src('02-a'), src('04-a'), src('09-a')]);
  assert.equal(texts[TRIP].replace(/\nreelPhotos:.*/, ''), trip);
  assert.match(messages[0], /^Edit trip Some: pictures for the reel/);
});

test('a save that says nothing of them leaves them, and an empty list takes them away', async () => {
  await save({ reelPhotos: names.slice(0, 3).map(src) });
  const kept = readTrip(texts[TRIP]).reelPhotos;
  assert.equal(kept.length, 3);
  await save({ summary: 'Other words.' });
  assert.deepEqual(readTrip(texts[TRIP]).reelPhotos, kept);
  await save({ reelPhotos: [] });
  assert.doesNotMatch(texts[TRIP], /reelPhotos/);
});

test('only this trip’s own pictures, none from a draft, and no more than a reel takes', async () => {
  for (const [bad, why] of [
    [['/photos/other-trip/a-day/01-a.jpg'], /isn’t among this trip’s/],
    [['/photos/some-trip/not-yet/01-a.jpg'], /isn’t among this trip’s/],
    [names.slice(0, 15).map(src), /at most 14/],
    [[src('01-a'), src('01-a')], /try again/],
    [[7], /try again/],
    ['all of them', /try again/],
    [null, /try again/],
  ] as const) {
    const out = await save({ reelPhotos: bad });
    assert.equal(out.status, 400, JSON.stringify(bad));
    assert.match(out.body.error, why);
  }
  assert.equal(trees.length, 0);
});
