/**
 * A photograph's whole way in, through the hosted admin's own routes: uploaded by the page's own
 * code, then saved with an entry, a new entry or a picture. GitHub and the counter store are
 * pretend; nothing leaves this machine.
 *
 * What it holds to: the only bytes a save will commit as a photograph are ones /api/admin/photo
 * cleaned and signed for. These files are public, and an original says where it was taken.
 */
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';

process.env.ADMIN_HOSTED = '1';
process.env.SESSION_SECRET = 'test-secret-test-secret-test-secret-0123';
process.env.ADMIN_EMAILS = 'someone@example.com';
process.env.KV_REST_API_URL = 'https://kv.example';
process.env.KV_REST_API_TOKEN = 'x';
process.env.GITHUB_TOKEN = 'x';
process.env.GITHUB_REPO = 'someone/somewhere';

const { POST: uploadPhoto } = await import('./photo.ts');
const { POST: uploadVideo } = await import('./video.ts');
const { POST: savePicture } = await import('./picture.ts');
const { save: saveEntry, create: newEntry } = await import('./entry.ts');
const { sessionCookie } = await import('../session.ts');
const { versionOf } = await import('../store/types.ts');
const { PICTURE_SLUG } = await import('../picture.ts');
const { signReceipt } = await import('../receipt.ts');
const { photoSent, sendPhoto } = await import('../views/editor/photos.ts');
const { edit, pictureNow, saveBody, start } = await import('../views/picture-form.ts');

const cookie = sessionCookie('someone@example.com').split(';')[0];
const sha = (b: Uint8Array | string) => createHash('sha1').update(b).digest('hex');

const ENTRY = 'src/content/entries/some-trip/a-day.mdx';
const entryText = [
  '---', 'title: "A day"', 'trip: "some-trip"', 'day: null', 'date: 2026-12-26', 'authors: ["andy"]', 'tags: []',
  'people: []', 'bethCried: false', 'draft: false', '---', '', 'We went out.', '',
].join('\n');
const TRIP = 'src/content/trips/some-trip.mdx';
const tripText = ['---', 'title: "Some trip"', 'countries: ["VN"]', '---', ''].join('\n');

// ---- the pretend outside world ----
let staged: Uint8Array[] = [];
let trees: { path: string; sha?: string | null; content?: string }[][] = [];
beforeEach(() => { staged = []; trees = []; });
const real = globalThis.fetch;
after(() => { globalThis.fetch = real; });
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  const say = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (url.host === 'kv.example') return say([{ result: 'OK' }, { result: 1 }]);
  assert.equal(url.host, 'api.github.com');
  if (url.pathname === '/graphql') {
    const entries = [[ENTRY, entryText], [TRIP, tripText]]
      .filter(([path]) => path.startsWith(`${body.variables.path}/`)).map(([path, text]) => ({ path, object: { text } }));
    return say({ data: { repository: { ref: { target: { oid: 'tip', file: { object: { entries } } } } } } });
  }
  if (url.pathname.endsWith('/git/blobs')) { staged.push(Buffer.from(body.content, 'base64')); return say({ sha: sha(staged.at(-1)!) }); }
  if (url.pathname.includes('/contents/')) return say([]);
  if (url.pathname.endsWith('/git/trees')) { trees.push(body.tree); return say({ sha: 'tree' }); }
  if (url.pathname.endsWith('/git/commits')) return say({ sha: 'c0ffee0123' });
  if (url.pathname.includes('/git/commits/')) return say({ tree: { sha: 'base' } });
  if (url.pathname.includes('/git/refs/')) return say({});
  return say({ object: { sha: 'tip' } });
}) as typeof fetch;

/** Hands a request to a route as the browser would, signed in. */
const to = (route: unknown) => async (path: string, init: RequestInit = {}) => {
  const headers = new Headers(init.headers);
  headers.set('origin', 'https://example.com');
  headers.set('cookie', cookie);
  headers.set('x-cleatus-admin', '1');
  return (route as (c: unknown) => Promise<Response>)({ request: new Request(`https://example.com${path}`, { ...init, headers }) });
};
const post = async (route: unknown, path: string, body: unknown) => {
  const res = await to(route)(path, { method: 'POST', body: JSON.stringify(body) });
  return { status: res.status, body: await res.json() };
};

/** A phone's own photograph: made-up, with a made-up place in it. */
const original = async () => new Uint8Array(await sharp({ create: { width: 40, height: 30, channels: 3, background: '#357' } })
  .withExif({ IFD0: { Make: 'SomePhone' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '39/1 0/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '98/1 0/1 0/1' } })
  .jpeg().toBuffer());
/** The page's own way of sending one, straight to the real route. */
const send = async () => sendPhoto(new Blob([await original() as BlobPart]), to(uploadPhoto) as never);

// ---- the three saves that take photographs, each given one as the page would send it ----
type Save = (token: string) => Promise<{ status: number; body: Record<string, unknown> }>;
const LINE = (src: string) => `<Photo src="${src}" alt="A lake" />`;
const IN_ENTRY = '/photos/some-trip/a-day/01-lake.jpg';
const IN_NEW = '/photos/some-trip/another-day/01-lake.jpg';
const HANOI = { name: 'Hanoi', lat: 21.0285, lng: 105.8542 };

const saves: Record<string, { file: string; save: Save }> = {
  'an entry': {
    file: `assets${IN_ENTRY}`,
    save: (token) => post(saveEntry, '/api/admin/entry', {
      path: ENTRY, version: versionOf(entryText), title: 'A day', body: `We went out.\n\n${LINE(IN_ENTRY)}\n`, photos: [photoSent(IN_ENTRY, token, { taken: null })],
    }),
  },
  'a new entry': {
    file: `assets${IN_NEW}`,
    save: (token) => post(newEntry, '/api/admin/new', {
      trip: 'some-trip', slug: 'another-day', title: 'Another day', date: '2026-12-26', day: null, authors: ['andy'], draft: false,
      body: `Out again.\n\n${LINE(IN_NEW)}\n`, photos: [photoSent(IN_NEW, token, { taken: null })],
    }),
  },
  'a picture': {
    file: 'assets/photos/pictures/a-lake/01-lake.jpg',
    save: (token) => {
      const s = [
        { do: 'title', value: 'A lake' } as const,
        { do: 'uploaded', file: 'lake.jpg', w: 40, h: 30, url: 'blob:x', token, day: null } as const,
      ].reduce(edit, start({
        hosted: true, isNew: true, slug: '', version: null, slugPattern: PICTURE_SLUG.source, taken: [], nextNumber: 1, noComponents: '',
        meta: { title: '', date: '2026-12-26', authors: ['andy'], tags: [], location: HANOI, trip: null, photos: [], updates: [], draft: false },
        body: '', problems: { story: [], updates: [] }, tripCountries: {},
      }, []));
      return post(savePicture, '/api/admin/picture', saveBody(s, pictureNow(s, HANOI), null, null));
    },
  },
};

for (const [what, { file, save }] of Object.entries(saves)) {
  test(`${what}: a photograph the page uploads is saved, and is the cleaned one`, async () => {
    const { token } = await send();
    const out = await save(token);
    assert.equal(out.status, 200, JSON.stringify(out.body));
    assert.equal(staged.length, 1);
    const held = Buffer.from(staged[0]).toString('latin1');
    assert.ok(!held.includes('SomePhone') && !held.includes('Exif'));
    assert.equal(trees.length, 1);
    assert.equal(trees[0].find((t) => t.path === file)?.sha, sha(staged[0]));
  });

  test(`${what}: anything else held for a save is refused as a photograph`, async () => {
    // A stretch of a video, which can't be looked into. This one is really a phone's own words about itself.
    const loose = new TextEncoder().encode('\x07\x07 +39.0000-098.0000/ SomePhone 15');
    const res = await to(uploadVideo)('/api/admin/video?kind=rest', { method: 'POST', body: loose as BodyInit });
    assert.equal(res.status, 200);
    const rest = await res.json();
    const clipRes = await to(uploadVideo)('/api/admin/video?kind=clip', {
      method: 'POST', body: readFileSync(new URL('../fixtures/video/clip.mp4', import.meta.url)) as unknown as BodyInit,
    });
    const clip = await clipRes.json();

    const { token: good } = await send();
    const [, signature] = good.split('.');
    const claim = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
    const bad: Record<string, unknown> = {
      'a stretch of video, by its token': rest.token,
      'a stretch of video, by its receipt': rest.receipt,
      'a video’s clip, by its receipt': clip.receipt,
      'a photograph’s token with nothing to say it was cleaned': sha(staged.at(-1)!),
      'a receipt with its claim changed': `${claim({ kind: 'photo', token: rest.token, bytes: loose.length, w: 40, h: 30 })}.${signature}`,
      'a receipt nobody signed': claim({ kind: 'photo', token: rest.token, bytes: loose.length, w: 40, h: 30 }),
      'a word': 'nope',
    };
    for (const [name, token] of Object.entries(bad)) {
      const out = await save(token as string);
      assert.equal(out.status, 400, `${name}: ${JSON.stringify(out.body)}`);
      // Fit to read on a phone, and it says which one.
      assert.match(String(out.body.error), /01-lake\.jpg.*expired.*add it again/, name);
    }
    assert.deepEqual(trees, [], 'nothing was committed');
  });
}

test('a photograph taken out of the text again is not looked at', async () => {
  const out = await post(saveEntry, '/api/admin/entry', {
    path: ENTRY, version: versionOf(entryText), title: 'A new title', body: 'We went out.\n', photos: [{ src: IN_ENTRY, token: 'f'.repeat(40) }],
  });
  assert.equal(out.status, 200, JSON.stringify(out.body));
  assert.deepEqual(trees[0].map((t) => t.path), [ENTRY]);
});

test('a receipt can only be a photograph’s if it was signed as one', async () => {
  const { token } = await send();
  const [body] = token.split('.');
  const said = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  const right = { kind: 'photo', token: sha(staged[0]), bytes: staged[0].length, w: 40, h: 30 } as const;
  assert.deepEqual(said, right);
  assert.equal(signReceipt(right), token);
});
