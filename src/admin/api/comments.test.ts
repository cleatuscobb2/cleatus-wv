/**
 * A comment's whole way in, through the public form's route and the admin's: waiting, trusted,
 * published. GitHub, the counter store and the mail are pretend; nothing leaves this machine.
 */
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { registerHooks } from 'node:module';

process.env.ADMIN_HOSTED = '1';
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-0123';
process.env.ADMIN_EMAILS = 'someone@example.com';
process.env.KV_REST_API_URL = 'https://kv.example';
process.env.KV_REST_API_TOKEN = 'x';
process.env.GITHUB_TOKEN = 'x';
process.env.GITHUB_REPO = 'someone/somewhere';
process.env.RESEND_API_KEY = 'x';
delete process.env.TURNSTILE_SECRET_KEY;

const entries = `export const getCollection = async (name, keep = () => true) => (name === 'comments' ? globalThis.onSite : Array.from({ length: 60 }, (_, i) => ({ id: 'a-trip/day-' + (i + 1), data: { trip: { id: 'a-trip' } } }))).filter(keep);`;
/** The comments the site was last built with, for a reader's reply to point at. */
const onSite: { id: string; data: { entry: string; name: string } }[] = (globalThis as any).onSite = [];
registerHooks({
  resolve: (name, context, next) => (name === 'astro:content'
    ? { url: `data:text/javascript,${encodeURIComponent(entries)}`, shortCircuit: true }
    : next(name, context)),
});
const { POST: send } = await import('./comment.ts');
const { POST: moderate } = await import('./comments.ts');
const { sessionCookie } = await import('../session.ts');
const { versionOf } = await import('../store/types.ts');
const signedIn = sessionCookie('someone@example.com').split(';')[0];

// ---- the pretend outside world ----
let counts = new Map<string, number>();
let once = new Set<string>();
let hashes = new Map<string, Map<string, string>>();
let commits: { message: string; files: { path: string; content: string }[] }[] = [];
let mails: { subject: string; text: string }[] = [];
let githubDown = false;
/** How many times everything was read from GitHub. */
let loads = 0;
/** What is on the site already, by path. */
const published = new Map<string, string>();
beforeEach(() => { published.clear(); onSite.length = 0; counts = new Map(); once = new Set(); hashes = new Map(); commits = []; mails = []; githubDown = false; });
const waiting = () => [...(hashes.get('cm:pending') ?? new Map()).values()].map((s) => JSON.parse(s));
const trusted = () => [...(hashes.get('cm:trusted') ?? new Map()).entries()];
const real = globalThis.fetch;
const complain = console.error;
console.error = () => {};
after(() => { globalThis.fetch = real; console.error = complain; });
let tree: { path: string; content: string }[] = [];
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const say = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (url.host === 'api.resend.com') { mails.push(body); return say({ id: 'm' }); }
  if (url.host === 'kv.example') {
    const run = ([op, key, ...args]: string[]) => {
      const h = hashes.get(key) ?? new Map<string, string>();
      if (op === 'INCR') { counts.set(key, (counts.get(key) ?? 0) + 1); return counts.get(key); }
      if (op === 'HLEN') return h.size;
      if (op === 'HGET') return h.get(args[0]) ?? null;
      if (op === 'HGETALL') return [...h].flat();
      if (op === 'HSET') { hashes.set(key, h.set(args[0], args[1])); return 1; }
      if (op === 'HDEL') return args.filter((f) => h.delete(f)).length;
      if (op === 'SET' && args.includes('NX') && !args.includes('0')) { if (once.has(key)) return null; once.add(key); }
      return 'OK';
    };
    return say(Array.isArray(body[0]) ? body.map((c: string[]) => ({ result: run(c) })) : { result: run(body) });
  }
  assert.equal(url.host, 'api.github.com');
  if (githubDown) return say({ message: 'down' }, 503);
  if (url.pathname === '/graphql') {
    loads++;
    const entries = [...published].map(([path, text]) => ({ path, object: { text } }));
    return say({ data: { repository: { ref: { target: { oid: 'tip', file: { object: { entries } } } } } } });
  }
  if (url.pathname.includes('/git/ref/')) return say({ object: { sha: 'tip' } });
  if (url.pathname.endsWith('/git/trees')) { tree = body.tree; return say({ sha: 'tree' }); }
  if (url.pathname.endsWith('/git/commits')) { commits.push({ message: body.message, files: tree }); return say({ sha: 'c0ffee1234567' }); }
  if (url.pathname.includes('/git/commits/')) return say({ tree: { sha: 'base' } });
  if (url.pathname.includes('/git/refs/')) return say({});
  throw new Error(`unexpected: ${url}`);
}) as typeof fetch;

// ---- a reader, with the cookie jar of one browser ----
const SITE = 'https://site.example';
function browser(ip = '203.0.113.7') {
  let cookie = '';
  return {
    get cookie() { return cookie; },
    set cookie(v: string) { cookie = v; },
    lastSet: '',
    async send(day: number, name = 'Jan', more: Record<string, string> = {}, headers: Record<string, string> = {}) {
      const form = new FormData();
      for (const [k, v] of Object.entries({ entry: `a-trip/day-${day}`, name, body: `Hello from day ${day}`, website: '', took: '', ...more })) form.set(k, v);
      const request = new Request(`${SITE}/api/comment`, {
        method: 'POST', body: form, headers: { origin: SITE, accept: 'application/json', ...(cookie ? { cookie } : {}), ...headers },
      });
      const res = await send({ request, clientAddress: ip } as never) as Response;
      this.lastSet = res.headers.get('set-cookie') ?? '';
      if (this.lastSet) cookie = this.lastSet.split(';')[0];
      return res;
    },
  };
}
const outcome = async (r: Promise<Response>) => ((await (await r).json()) as { outcome: string }).outcome;
async function admin(body: unknown, cookie = signedIn) {
  const res = await moderate({ request: new Request(`${SITE}/api/admin/comments`, {
    method: 'POST', body: JSON.stringify(body), headers: { origin: SITE, 'x-cleatus-admin': '1', cookie },
  }) } as never) as Response;
  return { status: res.status, body: await res.json().catch(() => null) as Record<string, any> };
}

test('a stranger’s comment waits, whatever name is typed', async () => {
  const jan = browser();
  await jan.send(1);
  await admin({ action: 'trust', id: waiting()[0].id });
  commits = [];
  assert.equal(await outcome(browser().send(2, 'Jan')), 'sent');
  assert.equal(commits.length, 0);
  assert.equal(waiting().length, 1);
});

test('trusting a reader publishes everything waiting from that browser, and nobody else’s', async () => {
  const jan = browser(), sam = browser('198.51.100.4');
  await jan.send(1); await sam.send(1, 'Sam'); await jan.send(2);
  const r = await admin({ action: 'trust', id: waiting().find((c) => c.name === 'Jan').id });
  assert.equal(r.status, 200);
  assert.equal(r.body.published, 2);
  assert.equal(r.body.ids.length, 2);
  assert.equal(r.body.trusted.name, 'Jan');
  assert.equal(commits.length, 1);
  assert.deepEqual(commits[0].files.map((f) => JSON.parse(f.content).entry), ['a-trip/day-1', 'a-trip/day-2']);
  assert.deepEqual(waiting().map((c) => c.name), ['Sam']);
});

test('a trusted reader’s next comment goes straight on the site', async () => {
  const jan = browser();
  await jan.send(1);
  await admin({ action: 'trust', id: waiting()[0].id });
  commits = [];
  assert.equal(await outcome(jan.send(2)), 'live');
  assert.equal(commits.length, 1);
  assert.equal(commits[0].message, 'Publish a trusted reader’s comment (a-trip/day-2)');
  assert.equal(waiting().length, 0);
});

test('nothing that recognises the browser is written into the public repository', async () => {
  const jan = browser();
  await jan.send(1);
  const { reader } = waiting()[0];
  const token = jan.cookie.split('=')[1];
  assert.equal(reader, createHash('sha256').update(token).digest('hex'));
  await admin({ action: 'trust', id: waiting()[0].id });
  await jan.send(2);
  assert.equal(commits.length, 2);
  for (const c of commits) for (const f of c.files) {
    assert.deepEqual(Object.keys(JSON.parse(f.content)), ['entry', 'name', 'date', 'body', 'badge']);
    assert.ok(!f.content.includes(reader) && !f.content.includes(token));
  }
  assert.ok(!JSON.stringify([...hashes].map(([k, h]) => [k, [...h]])).includes(token), 'the store keeps only its fingerprint');
});

test('a comment is never lost to a clock that runs fast; only one sent within three seconds is taken for a bot', async () => {
  const jan = browser();
  for (const ahead of [500, 60_000, 3_600_000]) await jan.send(1, 'Jan', { t: String(Date.now() + ahead) }); // a page opened before this was fixed
  assert.equal(waiting().length, 3);
  assert.equal(await outcome(jan.send(2, 'Jan', { took: '61000' })), 'sent');
  assert.equal(waiting().length, 4);
  assert.equal(await outcome(browser().send(3, 'A bot', { took: '400' })), 'sent'); // told nothing
  assert.equal(waiting().length, 4);
});

test('the cookie is the browser’s own, hidden from scripts, and only ever sent with a comment', async () => {
  const jan = browser();
  await jan.send(1);
  assert.match(jan.lastSet, /^__Secure-cw_reader=[\w-]{43}; Path=\/api\/comment; HttpOnly; Secure; SameSite=Strict; Max-Age=\d+$/);
  const first = jan.cookie;
  await jan.send(2);
  assert.equal(jan.cookie, first, 'the same browser keeps the same mark');
  jan.cookie = '__Secure-cw_reader=made-up';
  await jan.send(3);
  assert.notEqual(jan.cookie, '__Secure-cw_reader=made-up');
  // A robot that fell in the trap gets the same answer as anyone, cookie and all.
  const robot = browser();
  assert.equal(await outcome(robot.send(1, 'Bot', { website: 'x' })), 'sent');
  assert.ok(robot.lastSet);
  // Without JavaScript the answer is a redirect, and the cookie comes with it.
  const plain = await browser().send(4, 'Pat', {}, { accept: 'text/html' });
  assert.equal(plain.status, 303);
  assert.ok(plain.headers.get('set-cookie'));
});

const files = () => commits.flatMap((c) => c.files.map((f) => JSON.parse(f.content)));

test('a trusted reader’s comments wear the badge: those waiting, the next, and one published by hand', async () => {
  const jan = browser();
  await jan.send(1);
  await admin({ action: 'trust', id: waiting()[0].id });
  await jan.send(2);
  // Made to wait, though trusted, and then published by one of you.
  githubDown = true;
  await jan.send(3);
  githubDown = false;
  await admin({ action: 'publish', ids: [waiting()[0].id] });
  assert.deepEqual(files().map((f) => [f.entry, f.badge]), [['a-trip/day-1', true], ['a-trip/day-2', true], ['a-trip/day-3', true]]);
});

test('typing a trusted reader’s name earns no badge', async () => {
  const jan = browser(), copycat = browser('198.51.100.4');
  await jan.send(1);
  await admin({ action: 'trust', id: waiting()[0].id });
  commits = [];
  await copycat.send(2, 'Jan');
  await admin({ action: 'publish', ids: [waiting()[0].id] });
  assert.deepEqual(files().map((f) => [f.name, 'badge' in f]), [['Jan', false]]);
});

test('earlier comments get the badge only when you say so, and nothing else about them changes', async () => {
  const path = 'src/content/comments/a-trip/day-1/20261228-010203-abcd.json';
  const before = { entry: 'a-trip/day-1', name: 'Jan', date: '2026-12-28T01:02:03.000Z', body: 'Hé “there” 🐐\n\nBye', archival: true };
  published.set(path, `${JSON.stringify(before, null, 2)}\n`);
  const r = await admin({ action: 'badge', comments: [{ path, version: versionOf(published.get(path)!) }] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.badged, 1);
  assert.equal(commits.length, 1);
  assert.equal(commits[0].message, 'Give 1 comment the reader badge');
  assert.deepEqual(files(), [{ ...before, badge: true }]);
  // Changed since the page was opened: refused.
  assert.equal((await admin({ action: 'badge', comments: [{ path, version: 'old' }] })).status, 409);
  // Taken down in the meantime: "reload the page", not a file name.
  const gone = await admin({ action: 'badge', comments: [{ path: path.replace('abcd', 'gone'), version: 'v' }] });
  assert.deepEqual([gone.status, gone.body.error], [409, 'conflict']);
  // Nothing but a comment can be named.
  for (const bad of ['src/content/entries/a-trip/day-1.md', 'src/content/comments/../x/y/z.json', '']) {
    assert.equal((await admin({ action: 'badge', comments: [{ path: bad, version: 'v1' }] })).status, 400);
  }
  assert.equal(commits.length, 1);
});

test('badging many comments reads them from GitHub once, not once each', async () => {
  const comments = Array.from({ length: 6 }, (_, i) => {
    const path = `src/content/comments/a-trip/day-${i + 1}/20261228-010203-abcd.json`;
    published.set(path, JSON.stringify({ entry: `a-trip/day-${i + 1}`, name: 'Jan', date: '2026-12-28T01:02:03.000Z', body: 'Hi' }));
    return { path, version: versionOf(published.get(path)!) };
  });
  loads = 0;
  assert.equal((await admin({ action: 'badge', comments })).body.badged, 6);
  assert.ok(loads <= 2, `${loads} loads`);
  assert.equal(files().every((f) => f.badge === true), true);
});

test('stop trusting: the next one waits again', async () => {
  const jan = browser();
  await jan.send(1);
  const { body } = await admin({ action: 'trust', id: waiting()[0].id });
  assert.equal((await admin({ action: 'untrust', reader: body.trusted.id })).status, 200);
  assert.equal(trusted().length, 0);
  assert.equal(await outcome(jan.send(2)), 'sent');
  assert.equal(waiting().length, 1);
});

test('if GitHub can’t be reached, a trusted comment waits instead of being lost', async () => {
  const jan = browser();
  await jan.send(1);
  await admin({ action: 'trust', id: waiting()[0].id });
  githubDown = true;
  assert.equal(await outcome(jan.send(2)), 'sent');
  assert.equal(waiting().length, 1);
});

test('if publishing fails, nobody has been trusted and the comments still wait', async () => {
  const jan = browser();
  await jan.send(1);
  githubDown = true;
  assert.equal((await admin({ action: 'trust', id: waiting()[0].id })).status, 500);
  assert.equal(trusted().length, 0);
  assert.equal(waiting().length, 1);
});

test('past forty in a day, trusted comments wait, so your own saves still reach the site', async () => {
  const jan = browser();
  await jan.send(1);
  await admin({ action: 'trust', id: waiting()[0].id });
  const got = [];
  // From several addresses, as the hourly limit would stop one first.
  for (let i = 0; i < 42; i++) {
    const phone = browser(`203.0.113.${10 + Math.floor(i / 20)}`);
    phone.cookie = jan.cookie;
    got.push(await outcome(phone.send(2 + i)));
  }
  assert.equal(got.filter((o) => o === 'live').length, 40);
  assert.deepEqual(got.slice(40), ['sent', 'sent']);
  assert.equal(waiting().length, 2);
});

test('the email says which it is, and one kind never holds back the other', async () => {
  const jan = browser();
  await jan.send(1);
  assert.equal(mails[0].subject, 'A comment is waiting for you');
  await admin({ action: 'trust', id: waiting()[0].id });
  once.clear(); mails = [];
  await jan.send(2);
  await browser('198.51.100.4').send(3, 'Sam');
  assert.deepEqual(mails.map((m) => m.subject), ['A new comment is on the site', 'A comment is waiting for you']);
  assert.match(mails[0].text, /Jan/);
  assert.match(mails[0].text, /\/admin\/comments/);
});

test('only the two of you can trust anyone', async () => {
  const jan = browser();
  await jan.send(1);
  assert.equal((await admin({ action: 'trust', id: waiting()[0].id }, jan.cookie)).status, 404);
  assert.equal(trusted().length, 0);
  assert.equal((await admin({ action: 'trust', id: 'gone' })).status, 404);
  assert.equal((await admin({ action: 'untrust', reader: 'nonsense' })).status, 400);
  // A comment sent before browsers were remembered has nothing to trust.
  hashes.get('cm:pending')!.set('old', JSON.stringify({ id: 'old', entry: 'a-trip/day-1', name: 'Pat', body: 'Hi', date: '2026-12-01T00:00:00.000Z' }));
  assert.equal((await admin({ action: 'trust', id: 'old' })).status, 400);
});

// ---- replies ----
/** Puts a comment on the site; returns its path and version. */
function stands(day: number, id: string, more: Record<string, string> = {}) {
  const path = `src/content/comments/a-trip/day-${day}/${id}.json`;
  const text = `${JSON.stringify({ entry: `a-trip/day-${day}`, name: 'Jan', date: '2026-12-28T01:02:03.000Z', body: 'Hi', ...more }, null, 2)}\n`;
  published.set(path, text);
  onSite.push({ id: `a-trip/day-${day}/${id}`, data: { entry: `a-trip/day-${day}`, name: more.name ?? 'Jan' } });
  return { path, version: versionOf(text) };
}
const written = () => commits.at(-1)!.files.map((f) => ({ path: f.path, ...JSON.parse(f.content) }));
/** The form on an entry's page, sent from a browser where one of you is signed in. */
const asOwner = (more: Record<string, string>, headers: Record<string, string> = {}) =>
  browser().send(1, 'Somebody else', more, { cookie: signedIn, 'x-comment-as': 'owner', ...headers });
/** Signed in as Beth: the made-up address is the one the site knows as Beth's. */
const beth = { on: () => { process.env.BETH_EMAIL = 'someone@example.com'; }, off: () => { delete process.env.BETH_EMAIL; } };

test('a reader’s reply waits like any comment, and says which one it answers', async () => {
  stands(1, '20261228-010203-abcd');
  assert.equal(await outcome(browser().send(1, 'Sam', { replyTo: '20261228-010203-abcd' })), 'sent');
  assert.equal(waiting()[0].replyTo, '20261228-010203-abcd');
  assert.match(mails[0].text, /^Sam replied to Jan on /);
  await admin({ action: 'publish', ids: [waiting()[0].id] });
  assert.deepEqual(written().map((c) => [c.replyTo, c.name, 'by' in c]), [['20261228-010203-abcd', 'Sam', false]]);
});

test('a reply to nothing, or to a comment under another entry, is kept as a comment of its own', async () => {
  stands(2, '20261228-010203-abcd');
  for (const replyTo of ['20261228-010203-abcd', 'never-there', '../../x']) assert.equal(await outcome(browser().send(1, 'Sam', { replyTo })), 'sent');
  assert.deepEqual(waiting().map((c) => 'replyTo' in c), [false, false, false]);
});

test('signed in, your reply from the page goes straight on under your own name, whatever the form says', async () => {
  const jan = stands(1, '20261228-010203-abcd');
  beth.on();
  try { assert.equal(await outcome(asOwner({ replyTo: '20261228-010203-abcd', body: 'Thank you!', by: 'andy' })), 'live'); } finally { beth.off(); }
  assert.equal(commits.length, 1);
  assert.equal(commits[0].message, 'Beth replied to a comment (a-trip/day-1)');
  const [own] = written();
  assert.deepEqual([own.entry, own.replyTo, own.name, own.by, own.body], ['a-trip/day-1', '20261228-010203-abcd', 'Beth', 'beth', 'Thank you!']);
  assert.notEqual(own.path, jan.path);
  assert.equal(waiting().length + mails.length, 0);
});

test('nobody else can sign as one of you', async () => {
  stands(1, '20261228-010203-abcd');
  const reply = { replyTo: '20261228-010203-abcd' };
  beth.on();
  try {
    assert.equal(await outcome(browser().send(1, 'Beth', { by: 'beth', ...reply }, { 'x-comment-as': 'owner' })), 'signedout'); // not signed in
    assert.equal(await outcome(asOwner(reply, { cookie: `${signedIn}x` })), 'signedout'); // a made-up session
    assert.equal((await asOwner(reply, { origin: 'https://elsewhere.example' })).status, 403); // another site, from your browser
    assert.equal(await outcome(asOwner(reply, { 'x-comment-as': '' })), 'sent'); // the plain form, from your browser: waits
    assert.equal(await outcome(browser().send(1, 'Beth', { by: 'beth', ...reply })), 'sent'); // the plain form: waits, with no mark
  } finally { beth.off(); }
  assert.equal(commits.length, 0);
  assert.deepEqual(waiting().map((c) => 'by' in c), [false, false]);
});

test('an address that is neither of yours never ends up as a name on the page', async () => {
  const jan = stands(1, '20261228-010203-abcd');
  assert.equal(await outcome(asOwner({ replyTo: '20261228-010203-abcd' })), 'signedout');
  assert.equal((await admin({ action: 'reply', path: jan.path, body: 'Hello' })).status, 400);
  assert.equal(commits.length, 0);
});

test('from the page: an empty one, a comment that has gone, and GitHub being down each say so', async () => {
  stands(1, '20261228-010203-abcd');
  beth.on();
  try {
    assert.equal(await outcome(asOwner({ replyTo: '20261228-010203-abcd', body: '  ' })), 'invalid');
    assert.equal(await outcome(asOwner({ replyTo: '20261228-010203-gone' })), 'gone');
    assert.equal(await outcome(asOwner({ replyTo: '../../../x' })), 'gone');
    assert.equal(await outcome(asOwner({ entry: 'a-trip/no-such-day' })), 'invalid');
    githubDown = true;
    assert.equal(await outcome(asOwner({ replyTo: '20261228-010203-abcd' })), 'failed');
    githubDown = false;
    assert.equal(await outcome(asOwner({})), 'live'); // a comment of your own, to nobody
  } finally { beth.off(); }
  assert.deepEqual(written().map((c) => ['replyTo' in c, c.by]), [[false, 'beth']]);
});

test('from the admin: a reply to a published comment', async () => {
  const jan = stands(1, '20261228-010203-abcd');
  beth.on();
  try {
    const r = await admin({ action: 'reply', path: jan.path, body: 'Thank you!' });
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.reply.name, r.body.reply.by, r.body.reply.body], ['Beth', 'beth', 'Thank you!']);
    assert.equal(r.body.reply.path, commits[0].files[0].path);
    assert.equal(r.body.reply.version, versionOf(commits[0].files[0].content));
    assert.equal((await admin({ action: 'reply', path: jan.path, body: 'x'.repeat(4001) })).status, 400);
    assert.equal((await admin({ action: 'reply', path: jan.path.replace('abcd', 'gone'), body: 'Hello' })).status, 409);
    assert.equal((await admin({ action: 'reply', path: 'src/content/entries/a-trip/day-1.mdx', body: 'Hello' })).status, 400);
    assert.equal((await admin({ action: 'reply', path: jan.path, body: 'Hello' }, '')).status, 404);
  } finally { beth.off(); }
  assert.equal(commits.length, 1);
});

test('from the admin: answering a waiting comment publishes the two together', async () => {
  await browser().send(1);
  await browser('198.51.100.4').send(1, 'Sam');
  const jan = waiting().find((c) => c.name === 'Jan');
  beth.on();
  try {
    assert.equal((await admin({ action: 'reply', id: jan.id, body: '' })).status, 400);
    assert.equal(waiting().length, 2); // nothing let through by an empty reply
    assert.equal((await admin({ action: 'reply', id: jan.id, body: 'Thank you!' })).status, 200);
    assert.equal((await admin({ action: 'reply', id: jan.id, body: 'Again' })).status, 404);
  } finally { beth.off(); }
  assert.equal(commits.length, 1);
  assert.deepEqual(written().map((c) => [c.name, c.replyTo, c.by]), [['Jan', undefined, undefined], ['Beth', jan.id, 'beth']]);
  assert.deepEqual(waiting().map((c) => c.name), ['Sam']);
});

test('taking a comment down takes the replies the page showed with it, and nothing under another entry', async () => {
  const jan = stands(1, '20261228-010203-abcd');
  const reply = stands(1, '20261228-020304-efgh', { name: 'Beth', by: 'beth', replyTo: '20261228-010203-abcd' });
  const other = stands(2, '20261228-030405-ijkl');
  assert.equal((await admin({ action: 'remove', ...jan, replies: [other] })).status, 400);
  assert.equal((await admin({ action: 'remove', ...jan, replies: [{ ...reply, version: '' }] })).status, 400);
  assert.equal(commits.length, 0);
  assert.equal((await admin({ action: 'remove', ...jan, replies: [reply] })).status, 200);
  assert.deepEqual(commits[0].files.map((f) => f.path).sort(), [jan.path, reply.path]);
  assert.match(commits[0].message, /and 1 under it$/);
  assert.equal((await admin({ action: 'remove', ...other })).status, 200);
});

test('the badge leaves a reply a reply', async () => {
  const jan = stands(1, '20261228-020304-efgh', { replyTo: '20261228-010203-abcd' });
  await admin({ action: 'badge', comments: [jan] });
  assert.deepEqual([written()[0].replyTo, written()[0].badge], ['20261228-010203-abcd', true]);
});
