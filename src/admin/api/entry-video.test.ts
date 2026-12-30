/**
 * A video's whole way into an entry, through the hosted admin's own routes: uploaded piece by
 * piece, saved with a new entry or an old one, kept through an edit, and taken off. GitHub and
 * the counter store are pretend; nothing leaves this machine.
 */
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

process.env.ADMIN_HOSTED = '1';
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-0123';
process.env.ADMIN_EMAILS = 'someone@example.com';
process.env.KV_REST_API_URL = 'https://kv.example';
process.env.KV_REST_API_TOKEN = 'x';
process.env.GITHUB_TOKEN = 'x';
process.env.GITHUB_REPO = 'someone/somewhere';

const { POST: upload } = await import('./video.ts');
const { save, create } = await import('./entry.ts');
const { sessionCookie } = await import('../session.ts');
const { signReceipt } = await import('../receipt.ts');
const { versionOf } = await import('../store/types.ts');

const file = (name: string) => new Uint8Array(readFileSync(new URL(`../fixtures/video/${name}`, import.meta.url)));
const [full, clip] = ['full.mp4', 'clip.mp4'].map(file);
const cookie = sessionCookie('someone@example.com').split(';')[0];
const sha = (b: Uint8Array | string) => createHash('sha1').update(b).digest('hex');

const ENTRY = 'src/content/entries/some-trip/a-day.mdx';
const TRIP = 'src/content/trips/some-trip.mdx';
const tripText = ['---', 'title: "Some trip"', 'countries: ["VN"]', '---', ''].join('\n');
const head = [
  '---', 'title: "A day"', 'trip: "some-trip"', 'day: null', 'date: 2026-12-26', 'authors: ["andy"]', 'tags: []',
  'people: []', 'bethCried: false', 'draft: false', '---', '',
].join('\n');
const IMPORT = "import Video from '../../../components/Video.astro';";
const STILL = '/photos/some-trip/a-day/01-boats.jpg';
const VIDEO = (src = STILL) => `<Video src="${src}" caption="" />`;
const FILES = ['assets/photos/some-trip/a-day/01-boats-clip.mp4', 'assets/video/some-trip/a-day/01-boats.mp4.p01', 'assets/video/some-trip/a-day/01-boats.mp4.p02'];

// ---- the pretend outside world ----
let entry = '';
let files: string[] = [];
let trees: { path: string; sha?: string | null; content?: string }[][] = [];
let messages: string[] = [];
beforeEach(() => { entry = `${head}\nWe went out.\n`; files = []; trees = []; messages = []; });
const real = globalThis.fetch;
after(() => { globalThis.fetch = real; });
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const say = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (url.host === 'kv.example') return say([{ result: 'OK' }, { result: 1 }]);
  assert.equal(url.host, 'api.github.com');
  if (url.pathname === '/graphql') {
    const entries = [[ENTRY, entry], [TRIP, tripText]]
      .filter(([path]) => path.startsWith(`${body.variables.path}/`)).map(([path, text]) => ({ path, object: { text } }));
    return say({ data: { repository: { ref: { target: { oid: 'tip', file: { object: { entries } } } } } } });
  }
  if (url.pathname.endsWith('/git/blobs')) return say({ sha: sha(Buffer.from(body.content, 'base64')) });
  if (url.pathname.includes('/contents/')) {
    const dir = url.pathname.split('/contents/')[1];
    return say(files.filter((f) => f.slice(0, f.lastIndexOf('/')) === dir).map((f) => ({ type: 'file', name: f.slice(dir.length + 1) })));
  }
  if (url.pathname.endsWith('/git/trees')) { trees.push(body.tree); return say({ sha: 'tree' }); }
  if (url.pathname.endsWith('/git/commits')) { messages.push(body.message); return say({ sha: 'c0ffee0123' }); }
  if (url.pathname.includes('/git/commits/')) return say({ tree: { sha: 'base' } });
  if (url.pathname.includes('/git/refs/')) return say({});
  return say({ object: { sha: 'tip' } });
}) as typeof fetch;

const ask = async (route: unknown, path: string, body: BodyInit) => {
  const request = new Request(`https://example.com${path}`, {
    method: 'POST', body, headers: { origin: 'https://example.com', 'x-cleatus-admin': '1', cookie },
  });
  const res = await (route as (c: unknown) => Promise<Response>)({ request });
  return { status: res.status, body: await res.json() };
};
const send = async (kind: string, bytes: Uint8Array) => (await ask(upload, `/api/admin/video?kind=${kind}`, bytes as BodyInit)).body.receipt as string;
const still = signReceipt({ kind: 'photo', token: 'd'.repeat(40), bytes: 5000, w: 320, h: 180 });
const uploaded = async () => ({ clip: await send('clip', clip), parts: [await send('first', full.subarray(0, 200_000)), await send('rest', full.subarray(200_000))] });
const put = (over: Record<string, unknown>) => ask(save, '/api/admin/entry', JSON.stringify({ path: ENTRY, version: versionOf(entry), title: 'A day', ...over }));

test('a video goes in with an entry’s text, in one commit', async () => {
  const out = await put({ body: `We went out.\n\n${VIDEO()}\n`, photos: [{ src: STILL, token: still, video: await uploaded() }] });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.equal(trees.length, 1);
  const [text, ...rest] = trees[0];
  assert.equal(text.content, `${head}\n${IMPORT}\n\nWe went out.\n\n${VIDEO()}\n`);
  assert.deepEqual(rest.map((t) => [t.path, t.sha]), [
    [`assets${STILL}`, 'd'.repeat(40)], [FILES[0], sha(clip)], [FILES[1], sha(full.subarray(0, 200_000))], [FILES[2], sha(full.subarray(200_000))],
  ]);
  assert.match(messages[0], /\(\+1 video\)$/);
});

test('a new entry can start with one', async () => {
  const src = '/photos/some-trip/another-day/01-boats.jpg';
  const lake = '/photos/some-trip/another-day/02-lake.jpg';
  const out = await ask(create, '/api/admin/new', JSON.stringify({
    trip: 'some-trip', slug: 'another-day', title: 'Another day', date: '2026-12-26', day: null, authors: ['andy'], draft: false,
    body: `${VIDEO(src)}\n\n<Photo src="${lake}" caption="" />\n`,
    photos: [{ src, token: still, video: await uploaded() }, { src: lake, token: signReceipt({ kind: 'photo', token: 'e'.repeat(40), bytes: 9, w: 4, h: 3 }) }],
  }));
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual(trees[0].map((t) => t.path), [
    'src/content/entries/some-trip/another-day.mdx', `assets${src}`,
    ...FILES.map((f) => f.replace('a-day', 'another-day')), `assets${lake}`,
  ]);
  assert.match(messages[0], /\(\+1 photo, \+1 video\)$/);
});

test('a video never puts a position on the map, whatever the page says', async () => {
  const out = await put({ body: VIDEO(), photos: [{ src: STILL, token: still, video: await uploaded(), lat: 21.0285, lng: 105.8542 }] });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.ok(!trees[0].some((t) => t.path.endsWith('_coords.json')));
});

test('a video that isn’t all there is refused in words, and nothing is saved', async () => {
  const video = await uploaded();
  const no = async (photos: unknown[], words: RegExp, body = VIDEO()) => {
    const out = await put({ body, photos });
    assert.equal(out.status, 400, JSON.stringify(out.body));
    assert.match(String(out.body.error), words);
  };
  await no([{ src: STILL, token: still, video: { ...video, parts: video.parts.slice(0, 1) } }], /didn’t arrive in full/);
  await no([{ src: STILL, token: still, video: { ...video, clip: still } }], /out of order/);
  await no([{ src: STILL, token: still, video: { ...video, parts: ['nope'] } }], /expired/);
  await no([{ src: STILL, token: 'nope', video }], /expired/);
  // Its still alone is a photograph, not a video; and a line typed by hand has nothing behind it.
  await no([{ src: STILL, token: still }], /01-boats/);
  await no([], /01-boats/);
  await no([], /07-nothing/, `${VIDEO('/photos/some-trip/other-day/07-nothing.jpg')}\n`);
  assert.deepEqual(trees, []);
});

test('a video taken out of the text again, or shown as a photograph, isn’t kept', async () => {
  const photos = [{ src: STILL, token: still, video: await uploaded() }];
  assert.equal((await put({ body: 'We stayed in.\n', photos })).status, 200);
  assert.deepEqual(trees[0].map((t) => t.path), [ENTRY]);
  assert.equal((await put({ body: `<Photo src="${STILL}" caption="" />\n`, photos })).status, 200);
  assert.deepEqual(trees[1].map((t) => t.path), [ENTRY, `assets${STILL}`]);
  assert.match(messages[1], /\(\+1 photo\)$/);
});

test('a video already in the entry is kept through an edit, even if its files can’t be seen', async () => {
  entry = `${head}\n${IMPORT}\n\n${VIDEO()}\n`;
  const out = await put({ body: `New words.\n\n<Video src="${STILL}" caption="Boats" size="small" />\n` });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual(trees[0].map((t) => t.path), [ENTRY]);
});

test('a video taken off an entry takes its files with it, and the still stays', async () => {
  entry = `${head}\n${IMPORT}\n\nBefore.\n\n${VIDEO()}\n`;
  files = [`assets${STILL}`, ...FILES];
  const out = await put({ body: 'Before.\n' });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual(trees[0].filter((t) => t.sha === null).map((t) => t.path), FILES);
  assert.match(messages[0], /\(−1 video\)$/);
});

test('a video of another entry’s can be shown here, and is never deleted from here', async () => {
  const theirs = '/photos/some-trip/other-day/03-sea.jpg';
  files = ['assets/video/some-trip/other-day/03-sea.mp4.p01'];
  assert.equal((await put({ body: VIDEO(theirs) })).status, 200);
  entry = `${head}\n${IMPORT}\n\n${VIDEO(theirs)}\n`;
  assert.equal((await put({ body: 'Words alone.\n' })).status, 200);
  assert.deepEqual(trees[1].map((t) => t.path), [ENTRY]);
});
