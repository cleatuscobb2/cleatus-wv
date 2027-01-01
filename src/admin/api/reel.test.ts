/**
 * A reel's whole way onto a trip, through the hosted admin's own route: saved, saved again over the
 * old one, and taken off, and everything a save has to turn away. GitHub and the counter store are
 * pretend; nothing leaves this machine.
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

const { POST } = await import('./reel.ts');
const { sessionCookie } = await import('../session.ts');
const { signReceipt } = await import('../receipt.ts');
const { versionOf } = await import('../store/types.ts');
const cookie = sessionCookie('someone@example.com').split(';')[0];

const TRIP = 'src/content/trips/some-trip.mdx';
const REEL = 'src/content/reels/some-trip.json';
const A = '/photos/some-trip/a-day';
const VIDEOS = 'assets/video/reels/some-trip';
const STILLS = 'assets/photos/reels/some-trip';
const entry = [
  '---', 'title: "A day"', 'trip: "some-trip"', 'day: null', 'date: 2026-12-26', 'authors: ["andy"]', 'tags: []', 'people: []', 'bethCried: false',
  'draft: false', '---', '', ...['01-a', '02-b'].map((n) => `<Photo src="${A}/${n}.jpg" caption="" />\n`), `<Video src="${A}/03-c.jpg" caption="" />`, '',
].join('\n');

// ---- the pretend outside world ----
let texts: Record<string, string> = {};
let files: string[] = [];
let trees: { path: string; sha?: string | null; content?: string }[][] = [];
let messages: string[] = [];
let hits = 1;
let down = '';
/** Something that happens between the save's first look and its commit. */
let meanwhile: (() => void) | null = null;
beforeEach(() => {
  texts = { [TRIP]: ['---', 'title: "Some trip"', 'shortTitle: "Some"', 'countries: ["VN"]', '---', ''].join('\n'), 'src/content/entries/some-trip/a-day.mdx': entry };
  files = ['assets/video/some-trip/a-day/03-c.mp4.p01']; trees = []; messages = []; hits = 1; down = ''; meanwhile = null;
});
const real = globalThis.fetch;
after(() => { globalThis.fetch = real; });
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const say = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (url.host === 'kv.example') return say([{ result: 'OK' }, { result: hits }]);
  assert.equal(url.host, 'api.github.com');
  if (down && url.pathname.includes(down)) return say({ message: 'down' }, 503);
  if (url.pathname === '/graphql') {
    const entries = Object.entries(texts).filter(([path]) => path.startsWith(`${body.variables.path}/`)).map(([path, text]) => ({ path, object: { text } }));
    const data = (file: unknown) => ({ data: { repository: { ref: { target: { oid: 'tip', file } } } } });
    if (entries.length) return say(data({ object: { entries } }));
    // What GitHub really says of a folder that isn't there: 200, and an error (asked 2026-12-30).
    return say({ ...data(null), errors: [{ type: 'NOT_FOUND', path: ['repository', 'ref', 'target', 'file'], message: `Could not resolve file for path '${body.variables.path}'.` }] });
  }
  if (url.pathname.includes('/contents/')) {
    const dir = url.pathname.split('/contents/')[1];
    const here = files.filter((f) => f.slice(0, f.lastIndexOf('/')) === dir).map((f) => ({ type: 'file', name: f.slice(dir.length + 1) }));
    return here.length ? say(here) : say({ message: 'Not Found' }, 404);
  }
  if (url.pathname.endsWith('/git/trees')) { trees.push(body.tree); return say({ sha: 'tree' }); }
  if (url.pathname.endsWith('/git/commits')) { messages.push(body.message); return say({ sha: 'c0ffee0123' }); }
  if (url.pathname.includes('/git/commits/')) return say({ tree: { sha: 'base' } });
  if (url.pathname.includes('/git/refs/')) return say({});
  if (url.pathname.includes('/git/ref/')) { if (meanwhile) { meanwhile(); return say({ object: { sha: 'newer' } }); } return say({ object: { sha: 'tip' } }); }
  throw new Error(`nobody expected ${url}`);
}) as typeof fetch;

const ask = async (body: unknown, headers: Record<string, string> = {}) => {
  const request = new Request('https://example.com/api/admin/reel', {
    method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { origin: 'https://example.com', 'x-cleatus-admin': '1', cookie, ...headers },
  });
  const res = await (POST as unknown as (c: unknown) => Promise<Response>)({ request });
  return { status: res.status, body: await res.json().catch(() => null) };
};

// ---- what the page sends ----
const token = (n: number) => n.toString(16).padStart(40, '0');
const photo = (w: number, h: number, t = 1) => signReceipt({ kind: 'photo', token: token(t), bytes: 9000, w, h });
const first = (over: Record<string, unknown> = {}, t = 2) => signReceipt({ kind: 'first', token: token(t), bytes: 3000, total: 4000, w: 816, h: 1088, secs: 7, sound: false, ...over } as never);
const rest = (bytes = 1000, t = 3) => signReceipt({ kind: 'rest', token: token(t), bytes });
const tall = () => ({ still: photo(816, 1088), parts: [first(), rest()] });
const wide = () => ({ still: photo(1280, 720, 11), parts: [first({ w: 1280, h: 720, bytes: 4000 }, 12)] });
const shot = (over = {}) => ({ src: `${A}/01-a.jpg`, secs: 2, focus: [0.5, 0.5], whole: false, words: 'Hanoi', small: '26 Dec', join: 'melt', ...over });
const plan = (over = {}) => ({
  title: 'Here we go', look: 'as-shot', shots: [shot(), shot({ src: `${A}/03-c.jpg`, video: '/video/some-trip/a-day/03-c.mp4', from: 1.5, join: 'cut' }), shot({ join: 'whip' })], ...over,
});
const sent = (over = {}) => ({ trip: 'some-trip', version: null, plan: plan(), tall: tall(), wide: wide(), ...over });

/** The site as a first save leaves it. */
async function saved() {
  const out = await ask(sent());
  assert.equal(out.status, 200, JSON.stringify(out.body));
  for (const t of trees[0]) { if (t.content != null) texts[t.path] = t.content; else files.push(t.path); }
  trees = []; messages = [];
  return texts[REEL];
}

test('a reel goes in whole: its file, both stills and every part, in one commit', async () => {
  const out = await ask(sent());
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.equal(trees.length, 1);
  const [text, ...rest] = trees[0];
  assert.equal(text.path, REEL);
  const { reel } = out.body;
  assert.equal(text.content, `${JSON.stringify(reel, null, 2)}\n`);
  assert.deepEqual(out.body.versions, { [REEL]: versionOf(text.content!) });
  assert.deepEqual(rest.map((t) => [t.path, t.sha]), [
    [`${STILLS}/01-tall.jpg`, token(1)], [`${VIDEOS}/01-tall.mp4.p01`, token(2)], [`${VIDEOS}/01-tall.mp4.p02`, token(3)],
    [`${STILLS}/01-wide.jpg`, token(11)], [`${VIDEOS}/01-wide.mp4.p01`, token(12)],
  ]);
  assert.deepEqual(reel.tall, { src: '/video/reels/some-trip/01-tall.mp4', still: '/photos/reels/some-trip/01-tall.jpg', w: 816, h: 1088, secs: 7, bytes: 4000, parts: 2 });
  assert.deepEqual(reel.wide, { src: '/video/reels/some-trip/01-wide.mp4', still: '/photos/reels/some-trip/01-wide.jpg', w: 1280, h: 720, secs: 7, bytes: 4000, parts: 1 });
  assert.equal(reel.shots[1].video, '/video/some-trip/a-day/03-c.mp4');
  assert.equal(messages[0], 'New trip reel for Some: 3 shots, 7 seconds');
});

/** The trip's file with these waiting for a reel. */
const waiting = (text: string, ...names: string[]) => text.replace('countries:', `reelPhotos: [${names.map((n) => `"${A}/${n}.jpg"`).join(', ')}]\ncountries:`);
const chosen = (...names: string[]) => names.map((n) => `${A}/${n}.jpg`);
const inTree = (i: number) => trees[i].find((f) => f.path === TRIP)?.content;

test('the pictures a reel was made from have been used once it is saved, and a reel taken off leaves the trip alone', async () => {
  const plain = texts[TRIP];
  texts[TRIP] = waiting(plain, '01-a', '02-b', '03-c');
  const saved = await ask(sent({ picked: chosen('01-a', '02-b', '03-c') }));
  assert.equal(saved.status, 200);
  assert.equal(trees.length, 1, 'one commit for both');
  assert.equal(trees[0].find((f) => f.path === TRIP)?.content, plain);
  texts[REEL] = trees[0].find((f) => f.path === REEL)!.content!;
  await ask({ trip: 'some-trip', version: versionOf(texts[REEL]), remove: true });
  assert.equal(trees[1].some((f) => f.path === TRIP), false);
});

test('pictures chosen since the page was opened, or that the reel wasn’t made from, are left waiting', async () => {
  texts[TRIP] = waiting(texts[TRIP], '01-a', '02-b', '03-c');
  for (const picked of [undefined, chosen('01-a', '02-b'), chosen('02-b', '01-a', '03-c'), [], 'x', null, {}]) {
    trees = [];
    assert.equal((await ask(sent({ picked }))).status, 200, JSON.stringify(picked));
    assert.equal(trees.length, 1);
    assert.equal(inTree(0), undefined, JSON.stringify(picked));
  }
});

test('a trip saved while its reel is on its way is no reason to refuse the reel, and keeps what was saved', async () => {
  const plain = texts[TRIP];
  const picked = chosen('01-a', '02-b', '03-c');
  // Something else about the trip: the pictures have still been used.
  texts[TRIP] = waiting(plain, '01-a', '02-b', '03-c');
  const renamed = plain.replace('Some trip', 'Another name');
  meanwhile = () => { texts[TRIP] = waiting(renamed, '01-a', '02-b', '03-c'); };
  const out = await ask(sent({ picked }));
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.equal(trees.length, 1);
  assert.equal(inTree(0), renamed);
  // Other pictures: those wait for the next one.
  texts[TRIP] = waiting(plain, '01-a', '02-b', '03-c');
  trees = [];
  meanwhile = () => { texts[TRIP] = waiting(plain, '01-a', '02-b'); };
  assert.equal((await ask(sent({ picked }))).status, 200);
  assert.equal(trees.length, 1);
  assert.equal(inTree(0), undefined);
  // And one saved again and again: the reel goes in, and the trip is left as it is.
  texts[TRIP] = waiting(plain, '01-a', '02-b', '03-c');
  trees = [];
  let n = 0;
  meanwhile = () => { texts[TRIP] = waiting(plain.replace('Some trip', `Name ${n += 1}`), '01-a', '02-b', '03-c'); };
  assert.equal((await ask(sent({ picked }))).status, 200);
  assert.equal(trees.length, 1);
  assert.equal(inTree(0), undefined);
});

test('a second save takes the next numbers and clears the old videos, and only those', async () => {
  const text = await saved();
  files.push('assets/video/reels/other-trip/01-tall.mp4.p01', `${VIDEOS}/01-notes.mp4.p01`, `${VIDEOS}/readme.txt`);
  const out = await ask(sent({ version: versionOf(text) }));
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual(trees[0].filter((t) => t.sha === null).map((t) => t.path), [`${VIDEOS}/01-tall.mp4.p01`, `${VIDEOS}/01-tall.mp4.p02`, `${VIDEOS}/01-wide.mp4.p01`]);
  assert.equal(out.body.reel.tall.src, '/video/reels/some-trip/02-tall.mp4');
  assert.equal(out.body.reel.wide.still, '/photos/reels/some-trip/02-wide.jpg');
  assert.match(messages[0], /^Edit the trip reel for Some/);
});

test('taking it off takes the file and the videos, leaves the stills, and the next one starts after them', async () => {
  const text = await saved();
  const out = await ask({ trip: 'some-trip', version: versionOf(text), remove: true });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.equal(out.body.reel, null);
  assert.deepEqual(trees[0], [REEL, `${VIDEOS}/01-tall.mp4.p01`, `${VIDEOS}/01-tall.mp4.p02`, `${VIDEOS}/01-wide.mp4.p01`].map((path) => ({ path, mode: '100644', type: 'blob', sha: null })));
  assert.equal(messages[0], 'Remove the trip reel for Some');
  delete texts[REEL];
  files = files.filter((f) => !f.startsWith(VIDEOS));
  assert.equal((await ask(sent())).body.reel.tall.src, '/video/reels/some-trip/02-tall.mp4');
});

test('taking off a reel that isn’t there does nothing', async () => {
  files.push(`${VIDEOS}/01-tall.mp4.p01`);
  assert.deepEqual((await ask({ trip: 'some-trip', version: null, remove: true })).body, { commit: null, versions: {}, reel: null });
  assert.deepEqual(trees, []);
});

test('nothing a page or the stored file says decides where a save writes or what it deletes', async () => {
  const text = await saved();
  // The stored file, changed by hand to name somebody else's video.
  texts[REEL] = text.replaceAll('/video/reels/some-trip/01-tall.mp4', '/video/some-trip/a-day/03-c.mp4');
  const out = await ask(sent({
    version: versionOf(texts[REEL]), path: 'src/content/trips/some-trip.mdx', number: 7, src: '/video/x/y/01-z.mp4',
    tall: { ...tall(), src: '/video/some-trip/a-day/03-c.mp4', path: '../../x' },
    plan: { ...plan(), tall: { src: '/video/some-trip/a-day/03-c.mp4' }, extra: 'x' },
  }));
  assert.equal(out.status, 200, JSON.stringify(out.body));
  const own = /^(src\/content\/reels\/some-trip\.json|assets\/(photos|video)\/reels\/some-trip\/\d\d-(tall|wide)\.(jpg|mp4\.p\d\d))$/;
  for (const t of trees[0]) assert.match(t.path, own);
  assert.doesNotMatch(trees[0][0].content!, /extra|"path"|number/);
  assert.equal(out.body.reel.tall.src, '/video/reels/some-trip/02-tall.mp4');
  for (const trip of ['../trips/some-trip', 'some-trip/a-day', 'Some-Trip', '', 'some-trip\n', ['some-trip'], null, { toString: 'some-trip' }]) {
    assert.equal((await ask(sent({ trip }))).status, 400, JSON.stringify(trip));
  }
  assert.equal((await ask(sent({ trip: 'no-such-trip' }))).status, 404);
  assert.equal(trees.length, 1);
});

test('a reel changed since it was loaded is a conflict, and nothing is written', async () => {
  const text = await saved();
  const other = { plan: plan({ title: 'Another title' }) };
  for (const version of [null, undefined, 'something else', versionOf(`${text} `)]) {
    for (const what of [sent({ version, ...other }), sent({ version, tall: { still: photo(816, 1088), parts: [first({ total: 4001 }), rest(1001)] } }), sent({ version, plan: {} }),  { trip: 'some-trip', version, remove: true }]) {
      const out = await ask(what);
      assert.deepEqual([out.status, out.body], [409, { error: 'conflict', paths: [REEL] }]);
    }
  }
  assert.equal((await ask(sent({ version: { toString: 'x' }, ...other }))).status, 409);
  // And one that changes between the first look and the commit.
  meanwhile = () => { texts[REEL] = `${text}\n`; };
  assert.equal((await ask(sent({ version: versionOf(text), ...other }))).status, 409);
  assert.deepEqual(trees, []);
});

test('a save whose answer was lost can be asked for again: it is done, and done once', async () => {
  const out = await ask(sent());
  const text = trees[0][0].content!;
  const land = () => { texts[REEL] = text; files.push(...trees[0].slice(1).map((t) => t.path)); trees = []; };
  land();
  // The page still has no version for it, as before the first asking.
  assert.deepEqual((await ask(sent())), { status: 200, body: { commit: null, versions: { [REEL]: versionOf(text) }, reel: out.body.reel } });
  assert.deepEqual(trees, []);
  // The same, when the first asking lands while the second is being looked at.
  delete texts[REEL];
  meanwhile = () => { texts[REEL] = text; };
  assert.deepEqual((await ask(sent())).body, { commit: null, versions: { [REEL]: versionOf(text) }, reel: out.body.reel });
  assert.deepEqual(trees, []);
});

test('taking a reel off that is off already is done, whatever version the page had', async () => {
  const text = await saved();
  delete texts[REEL];
  assert.deepEqual(await ask({ trip: 'some-trip', version: versionOf(text), remove: true }), { status: 200, body: { commit: null, versions: {}, reel: null } });
  // But a reel can't be saved over one that somebody has taken off.
  assert.equal((await ask(sent({ version: versionOf(text) }))).status, 409);
  assert.deepEqual(trees, []);
});

test('a refusal says whether the cut should be sent again, or made again, or neither would help', async () => {
  const again = async (over: Record<string, unknown>) => { const out = await ask(sent(over)); return [out.status, out.body.again]; };
  assert.deepEqual(await again({ tall: { still: photo(816, 1088), parts: [first(), 'old'] } }), [400, 'send']);
  assert.deepEqual(await again({ tall: { still: photo(816, 1088), parts: [first({ sound: true }), rest()] } }), [400, 'make']);
  assert.deepEqual(await again({ plan: plan({ shots: [shot({ src: `${A}/09-nothing.jpg` }), shot(), shot()] }) }), [400, undefined]);
});

test('only this server’s own receipts are taken, of the right kind, shape, order and length, with no sound', async () => {
  const no = async (over: Record<string, unknown>, words: RegExp) => {
    const out = await ask(sent(over));
    assert.equal(out.status, 400, JSON.stringify(out.body));
    assert.match(out.body.error, words);
  };
  const cut = (parts: unknown, still: unknown = photo(816, 1088)) => ({ tall: { still, parts } });
  await no({ tall: undefined }, /phone cut didn’t arrive/);
  await no({ wide: null }, /laptop cut didn’t arrive/);
  await no({ wide: { still: photo(1280, 720), parts: [] } }, /laptop cut didn’t arrive/);
  await no(cut('nope'), /didn’t arrive/);
  await no(cut(Array.from({ length: 7 }, (_, i) => rest(1000, 20 + i))), /didn’t arrive/);
  await no(cut([first(), 'nope']), /too long ago/);
  await no(cut([first(), `${rest()}x`]), /too long ago/);
  await no(cut([first(), rest()], null), /too long ago/);
  await no(cut([first(), rest()], signReceipt({ kind: 'clip', token: token(1), bytes: 9 })), /out of order/); // a clip as the still
  await no(cut([first(), rest()], rest(9, 1)), /out of order/); // something never looked at, as the still
  await no(cut([rest(), first()]), /out of order/);
  await no(cut([photo(816, 1088), rest()]), /out of order/);
  await no(cut([first(), signReceipt({ kind: 'clip', token: token(3), bytes: 1000 })]), /out of order/);
  await no(cut([first({ total: 6000 }), first({ total: 6000 }, 3)]), /out of order/);
  await no(cut([first()]), /didn’t arrive in full/);
  await no(cut([first(), rest(999)]), /didn’t arrive in full/);
  await no(cut([first({ total: 9000 }), rest(3000), rest(3000)]), /out of order/); // one part twice
  await no(cut([first({ total: 7000 }), rest(1000), rest(3000, 4)]), /out of order/); // the last part in the middle
  await no(cut([first({ bytes: 1000 }), rest(3000)]), /out of order/);
  await no(cut([first({ bytes: 4_000_000, total: 24_000_000 }), ...[3, 4, 5, 6, 7].map((t) => rest(4_000_000, t))]), /didn’t arrive in full/); // too heavy
  await no(cut([first({ sound: true }), rest()]), /phone cut has sound/);
  await no({ wide: { ...wide(), parts: [first({ w: 1280, h: 720, bytes: 4000, sound: true })] } }, /laptop cut has sound/);
  await no({ tall: wide(), wide: tall() }, /phone cut isn’t 816 by 1088/);
  await no({ wide: { ...wide(), still: photo(816, 1088) } }, /laptop cut isn’t 1280 by 720/);
  await no(cut([first({ w: 360, h: 640 }), rest()]), /isn’t 816 by 1088/);
  await no(cut([first({ secs: 9 }), rest()]), /isn’t as long as the reel/);
  assert.deepEqual(trees, []);
});

test('a shot of something the trip doesn’t have is refused, in words', async () => {
  const no = async (shots: unknown[], words: RegExp) => {
    const out = await ask(sent({ plan: plan({ shots }) }));
    assert.equal(out.status, 400, JSON.stringify(out.body));
    assert.match(out.body.error, words);
  };
  const theirs = 'src/content/entries/other-trip/x.mdx';
  texts[theirs] = entry.replaceAll('some-trip', 'other-trip');
  await no([shot(), shot(), shot({ src: '/photos/other-trip/a-day/01-a.jpg' })], /Shot 3 isn’t one of this trip’s/);
  await no([shot({ src: `${A}/09-nothing.jpg` }), shot(), shot()], /Shot 1 isn’t/);
  await no([shot({ src: 'https://example.com/x.jpg' }), shot(), shot()], /Shot 1 isn’t/);
  await no([shot(), shot({ video: '/video/some-trip/a-day/01-a.mp4', from: 0 }), shot()], /Shot 2 isn’t/); // a photograph said to be a video
  await no([shot(), shot()], /at least 3/);
  files = []; // the video's parts have gone, so it is a photograph now
  await no(plan().shots, /Shot 2 isn’t/);
  assert.deepEqual(trees, []);
});

test('a flight is the one the site has between the two photos, and there is no other', async () => {
  const part = { x: 0, y: 0, w: 1, h: 1 };
  const flight = { video: '/video/flights/some-trip/01.mp4', from: `${A}/01-a.jpg`, fromPart: part, to: `${A}/02-b.jpg`, toPart: part };
  const flown = () => sent({ plan: plan({ shots: [{}, { src: `${A}/02-b.jpg`, join: 'fly', flight: { ...flight, video: '/video/not/ours.mp4' } }, {}].map((s) => shot({ secs: 1.1, ...s })) }) });
  const none = await ask(flown());
  assert.equal(none.status, 400);
  assert.match(none.body.error, /Shot 2 has no flight/);
  assert.deepEqual(trees, []);
  texts['src/content/flights/some-trip.json'] = JSON.stringify([flight]);
  assert.equal((await ask(flown())).status, 400, 'nor one whose video isn’t there');
  files.push('assets/video/flights/some-trip/01.mp4.p01');
  const out = await ask(flown());
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual(out.body.reel.shots[1].flight, flight);
});

test('a site that can’t be read is not taken for one with nothing in it', async () => {
  const text = await saved();
  hits = 61; // nor is asking again while it can't be read counted against an hour's saves
  down = '/graphql';
  assert.equal((await ask(sent({ version: versionOf(text) }))).status, 500);
  hits = 1;
  for (down of ['/contents/', '/graphql']) {
    for (const what of [sent({ version: versionOf(text) }), { trip: 'some-trip', version: versionOf(text), remove: true }]) {
      const out = await ask(what);
      assert.equal(out.status, 500);
      assert.match(out.body.error, /try again/);
    }
  }
  assert.deepEqual(trees, []);
});

test('a commit that fails is an error, not a save', async () => {
  down = '/git/trees';
  const out = await ask(sent());
  assert.equal(out.status, 500);
  assert.equal(out.body.reel, undefined);
});

test('nobody saves without signing in, or from another site, or all day long', async () => {
  assert.notEqual((await ask(sent(), { cookie: '' })).status, 200);
  assert.notEqual((await ask(sent(), { origin: 'https://elsewhere.example' })).status, 200);
  assert.notEqual((await ask(sent(), { 'x-cleatus-admin': '' })).status, 200);
  for (const body of ['', 'null', '[]', '"x"', '{']) assert.equal((await ask(body)).status, 400, body);
  hits = 61;
  assert.equal((await ask(sent())).status, 429);
  assert.deepEqual(trees, []);
});
