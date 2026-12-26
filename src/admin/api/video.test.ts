/**
 * A video's whole way in, through the hosted admin's own routes: uploaded piece by piece, then
 * saved with its picture. GitHub and the counter store are pretend; nothing leaves this machine.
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
const { POST: save } = await import('./picture.ts');
const { sessionCookie } = await import('../session.ts');
const { signReceipt } = await import('../receipt.ts');
const { picturePath, pictureText } = await import('../picture.ts');
const { versionOf } = await import('../store/types.ts');
const { MAX_CLIP_BYTES, PART_BYTES } = await import('../video-rules.ts');

const file = (name: string) => new Uint8Array(readFileSync(new URL(`../fixtures/video/${name}`, import.meta.url)));
const [full, clip, phone] = ['full.mp4', 'clip.mp4', 'phone-original.mp4'].map(file);
const cookie = sessionCookie('someone@example.com').split(';')[0];
const sha = (b: Uint8Array | string) => createHash('sha1').update(b).digest('hex');

// ---- the pretend outside world ----
let hits = 1;
let page: string | null = null;
let files: string[] = [];
let staged: string[] = [];
let trees: { path: string; sha?: string | null; content?: string }[][] = [];
beforeEach(() => { hits = 1; page = null; files = []; staged = []; trees = []; });
const real = globalThis.fetch;
after(() => { globalThis.fetch = real; });
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const say = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (url.host === 'kv.example') return say([{ result: 'OK' }, { result: hits }]);
  assert.equal(url.host, 'api.github.com');
  if (url.pathname === '/graphql') {
    const entries = body.variables.path === 'src/content/pictures' && page ? [{ path: picturePath('hanoi'), object: { text: page } }] : [];
    return say({ data: { repository: { ref: { target: { oid: 'tip', file: { object: { entries } } } } } } });
  }
  if (url.pathname.endsWith('/git/blobs')) { staged.push(sha(Buffer.from(body.content, 'base64'))); return say({ sha: staged.at(-1) }); }
  if (url.pathname.includes('/contents/')) {
    const dir = url.pathname.split('/contents/')[1];
    return say(files.filter((f) => f.slice(0, f.lastIndexOf('/')) === dir).map((f) => ({ type: 'file', name: f.slice(dir.length + 1) })));
  }
  if (url.pathname.endsWith('/git/trees')) { trees.push(body.tree); return say({ sha: 'tree' }); }
  if (url.pathname.endsWith('/git/commits')) return say({ sha: 'c0ffee0123' });
  if (url.pathname.includes('/git/commits/')) return say({ tree: { sha: 'base' } });
  if (url.pathname.includes('/git/refs/')) return say({});
  return say({ object: { sha: 'tip' } });
}) as typeof fetch;

const ask = async (route: typeof upload, path: string, body: BodyInit, headers: Record<string, string> = {}) => {
  const request = new Request(`https://example.com${path}`, {
    method: 'POST', body, headers: { origin: 'https://example.com', 'x-cleatus-admin': '1', cookie, ...headers },
  });
  const res = await (route as (c: unknown) => Promise<Response>)({ request });
  const text = await res.text();
  return { status: res.status, body: text.startsWith('{') ? JSON.parse(text) : text };
};
const send = (kind: string, bytes: Uint8Array, headers?: Record<string, string>) => ask(upload, `/api/admin/video?kind=${kind}`, bytes as BodyInit, headers);
const STILL = '/photos/pictures/hanoi/01-traffic.jpg';
/** What /api/admin/photo answers for a photograph it holds under `held`. */
const photoReceipt = (held: string) => signReceipt({ kind: 'photo', token: held, bytes: 5000, w: 1280, h: 720 });
const item = { src: STILL, w: 1280, h: 720, caption: '' };
const picture = (photos: unknown[]) => ({
  title: 'Traffic', date: '2026-12-01', authors: ['andy'], tags: [], location: null, trip: null, updates: [], draft: false, body: 'Hello.', photos,
});
const put = (over: Record<string, unknown>) => ask(save, '/api/admin/picture', JSON.stringify({ slug: 'hanoi', isNew: true, version: null, staged: [], ...over }));

test('each piece is answered with what was found, and a receipt', async () => {
  const c = await send('clip', clip);
  assert.equal(c.status, 200);
  assert.deepEqual({ ...c.body, receipt: '' }, { token: sha(clip), bytes: clip.length, receipt: '' });

  const f = await send('first', full.subarray(0, 200_000));
  assert.equal(f.status, 200);
  assert.deepEqual(Object.keys(f.body).sort(), ['bytes', 'h', 'receipt', 'secs', 'sound', 'token', 'total', 'w']);
  assert.deepEqual([f.body.bytes, f.body.total, f.body.w, f.body.h, f.body.sound], [200_000, full.length, 320, 180, true]);

  const r = await send('rest', full.subarray(200_000));
  assert.deepEqual({ ...r.body, receipt: '' }, { token: sha(full.subarray(200_000)), bytes: full.length - 200_000, receipt: '' });
});

test('a piece the site won’t take is refused in words, and never stored', async () => {
  const no = async (kind: string, bytes: Uint8Array) => {
    const out = await send(kind, bytes);
    assert.equal(out.status, 400, `${kind}: ${JSON.stringify(out.body)}`);
    assert.doesNotMatch(out.body.error, /box|moov|mdat|receipt|HMAC/i);
  };
  await no('clip', phone);
  await no('first', phone);
  await no('clip', full); // has sound
  await no('clip', clip.subarray(0, 5000));
  await no('clip', new Uint8Array(MAX_CLIP_BYTES + 1));
  await no('rest', new Uint8Array(PART_BYTES + 1));
  await no('rest', new Uint8Array(0));
  await no('whole', full);
  const altered = (find: string, skip: number, value: number) => {
    const b = full.slice();
    new DataView(b.buffer).setUint32(Buffer.from(b).indexOf(find, 0, 'latin1') + skip, value);
    return b;
  };
  await no('first', altered('mvhd', 20, 62 * 57_600)); // 62 seconds, as these files count them
  await no('first', altered('mdat', -4, 30_000_000)); // says it is 30 MB
  assert.deepEqual(staged, []);
});

test('a later part can’t be a file in its own right', async () => {
  const text = (s: string) => new Uint8Array(Buffer.from(s, 'latin1'));
  const [front, after] = [full.subarray(200_000, 200_004), full.subarray(200_000, 201_000)];
  const starts: Record<string, Uint8Array> = {
    JPEG: text('\xff\xd8\xff\xe1\x00\x20Exif\0\0'), PNG: text('\x89PNG\r\n\x1a\n'), GIF: text('GIF89a'), WebP: text('RIFF\x10\0\0\0WEBP'),
    BMP: text('BM\x36\x10\0\0\0\0\0\0\x36\0\0\0'), 'TIFF, one way': text('II*\0'), 'TIFF, the other': text('MM\0*'),
    Matroska: text('\x1a\x45\xdf\xa3'), PDF: text('%PDF-1.7'), ZIP: text('PK\x03\x04'),
    ...Object.fromEntries(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip'].map((n) => [n, new Uint8Array([...front, ...text(n)])])),
  };
  for (const [name, start] of Object.entries(starts)) {
    const out = await send('rest', new Uint8Array([...start, ...after]));
    assert.equal(out.status, 400, name);
    assert.match(out.body.error, /add the video again/);
  }
  const page = '<svg xmlns="http://www.w3.org/2000/svg"><title>+21.0285+105.8542</title></svg>';
  for (const s of [page, `\n  ${page}`, `\xef\xbb\xbf${page}`, '<!DOCTYPE html><html></html>', '<?xml version="1.0"?><gpx></gpx>']) {
    assert.equal((await send('rest', text(s))).status, 400, s);
  }
  for (const b of [phone, full, clip]) assert.equal((await send('rest', b)).status, 400);
  assert.deepEqual(staged, []);

  // The middle of a video can begin with any byte, "<" and "BM" among them, and then it has to be let through.
  for (const start of [text('<\x00\x00\x01'), text('<a\x00\x9f\x02'), text('BM\x01\x02\x03\x04\x05\x06\x07'), text('\xff\xd8'), text('P')]) {
    assert.equal((await send('rest', new Uint8Array([...start, ...after]))).status, 200, String(start));
  }
  assert.equal((await send('rest', text('<'))).status, 200);
});

test('only somebody signed in, on this site, and not too often', async () => {
  assert.equal((await send('clip', clip, { cookie: '' })).status, 404);
  assert.equal((await send('clip', clip, { origin: 'https://elsewhere.example' })).status, 403);
  assert.equal((await send('clip', clip, { 'x-cleatus-admin': '' })).status, 403);
  hits = 301;
  assert.equal((await send('clip', clip)).status, 429);
  assert.deepEqual(staged, []);
});

test('a video is saved with its picture, kept through an edit, and removed with its files', async () => {
  const [c, a, b] = [await send('clip', clip), await send('first', full.subarray(0, 200_000)), await send('rest', full.subarray(200_000))];
  const video = { clip: c.body.receipt, parts: [a.body.receipt, b.body.receipt] };
  const still = { src: STILL, token: photoReceipt('d'.repeat(40)) };

  assert.equal((await put({ picture: picture([{ ...item, video }]) })).status, 400); // no still
  assert.equal((await put({ picture: picture([{ ...item, video: { ...video, parts: [a.body.receipt] } }]), staged: [still] })).status, 400);
  assert.equal(trees.length, 0);

  const made = await put({ picture: picture([{ ...item, video }]), staged: [still] });
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const [text, ...rest] = trees[0];
  assert.deepEqual(rest.map((t) => [t.path, t.sha]), [
    ['assets/photos/pictures/hanoi/01-traffic.jpg', 'd'.repeat(40)],
    ['assets/photos/pictures/hanoi/01-traffic-clip.mp4', sha(clip)],
    ['assets/video/pictures/hanoi/01-traffic.mp4.p01', sha(full.subarray(0, 200_000))],
    ['assets/video/pictures/hanoi/01-traffic.mp4.p02', sha(full.subarray(200_000))],
  ]);
  const kept = {
    src: '/video/pictures/hanoi/01-traffic.mp4', clip: '/photos/pictures/hanoi/01-traffic-clip.mp4',
    secs: Math.round(a.body.secs * 10) / 10, bytes: full.length, parts: 2, sound: true,
  };
  const base = picture([{ ...item, video: kept }]);
  assert.equal(text.content, pictureText({ ...base, authors: ['andy'] } as never, 'Hello.'));

  // A new caption: the page says nothing true about the video, and it doesn't matter.
  page = text.content!;
  files = rest.map((t) => t.path);
  const edited = await put({ isNew: false, version: versionOf(page!), picture: picture([{ ...item, caption: 'Loud', video: { secs: 1 } }]) });
  assert.equal(edited.status, 200, JSON.stringify(edited.body));
  assert.equal(trees[1].length, 1);
  assert.ok(trees[1][0].content!.includes(JSON.stringify({ ...item, caption: 'Loud', video: kept })));

  // Taken off: the clip and the parts go; the still stays, as any photograph's file does.
  const photo = { src: '/photos/pictures/hanoi/02-b.jpg', w: 10, h: 10, caption: '' };
  const off = await put({ isNew: false, version: versionOf(page!), picture: picture([photo]), staged: [{ src: photo.src, token: photoReceipt('e'.repeat(40)) }] });
  assert.equal(off.status, 200, JSON.stringify(off.body));
  assert.deepEqual(trees[2].filter((t) => t.sha === null).map((t) => t.path), files.slice(1));

  assert.equal((await put({ isNew: false, version: 'old', picture: picture([{ ...item, video: { clip: 'x', parts: [] } }]) })).status, 409);
});
