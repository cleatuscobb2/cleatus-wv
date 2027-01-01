import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { FsStore as Laptop } from './fs-store.ts';
import { GitHubStore } from './github-store.ts';
import { ConflictError, editKind, versionOf, type Edit } from './types.ts';

// Everything here happens in a folder of its own, uploads waiting for a save included (fs-store.ts reads this as it loads).
const scratch = mkdtempSync(join(tmpdir(), 'cleatus-store-test-'));
process.env.TMPDIR = process.env.TEMP = process.env.TMP = scratch;
const { FsStore } = await import('./fs-store.ts');

const TOKEN = 'a'.repeat(40);
const DIR = 'assets/photos/pictures/hanoi';
const PARTS = 'assets/video/pictures/hanoi';
const STILL = `${DIR}/01-traffic.jpg`;
const CLIP = `${DIR}/01-traffic-clip.mp4`;
const PART = `${PARTS}/01-traffic.mp4.p01`;
const PART2 = `${PARTS}/01-traffic.mp4.p02`;
const PAGE = 'src/content/pictures/hanoi.mdx';
const REEL = 'src/content/reels/vietnam.json';

const add = (path: string, staged = TOKEN): Edit => ({ path, staged, baseVersion: null });
const gone = (path: string): Edit => ({ path, remove: true, baseVersion: null });

test('uploads go to a photograph’s, a clip’s or a part’s own place, and nowhere else', () => {
  for (const p of [
    STILL, CLIP, PART, `${PARTS}/112-a.mp4.p12`, 'assets/photos/japan-2022/onsen/01-a.jpg',
    'assets/photos/japan-2022/onsen/01-a-clip.mp4', 'assets/video/japan-2022/onsen/01-a.mp4.p01', // an entry's
  ]) assert.equal(editKind(add(p)), 'upload', p);
  for (const p of [
    `${DIR}/01-traffic.mp4`, // a full video must not sit where it is served whole
    'assets/video/onsen/01-a.mp4.p01', 'assets/video/a/b/c/01-a.mp4.p01', 'assets/photos/japan-2022/01-a-clip.mp4',
    `${PARTS}/01-traffic.mp4`, `${PARTS}/01-traffic.mp4.p1`, `${PARTS}/01-traffic.mp4.p00`, `${PARTS}/01-traffic.mp4.p001`,
    `${PARTS}/01-traffic.mov.p01`, `${PARTS}/01-Traffic.mp4.p01`, `${PARTS}/x/01-a.mp4.p01`, `${PARTS}/../01-a.mp4.p01`,
    `public/video/pictures/hanoi/01-traffic.mp4`, `raw/${PART}`, `/${PART}`, `${PART}\n`, PAGE,
  ]) assert.throws(() => editKind(add(p)), Error, p);
});

test('a video’s files are only ever added whole, never written as text or over another', () => {
  assert.throws(() => editKind({ path: PART, text: 'x', baseVersion: null }));
  assert.throws(() => editKind({ ...add(PART), baseVersion: 'v1' }));
  assert.throws(() => editKind({ ...add(PART), staged: 'nope' }));
});

test('only a video’s files, published comments and a trip’s reel can be removed', () => {
  assert.equal(editKind(gone(CLIP)), 'remove');
  assert.equal(editKind(gone(PART)), 'remove');
  assert.equal(editKind({ path: 'src/content/comments/a/b/c.json', remove: true, baseVersion: 'v1' }), 'remove');
  assert.equal(editKind({ path: REEL, remove: true, baseVersion: 'v1' }), 'remove');
  for (const p of [STILL, PAGE, 'src/content/comments/a/b/c.json', `${PARTS}/01-traffic.mp4`, REEL]) assert.throws(() => editKind(gone(p)), Error, p);
  for (const p of [
    PAGE, 'src/content/trips/vietnam.mdx', 'src/content/reels/a/b.json', 'src/content/reels/../a.json', 'src/content/reels/A.json',
    'src/content/reels/a.mdx', 'src/content/instagram/posts.json', `${REEL}\n`,
  ]) assert.throws(() => editKind({ path: p, remove: true, baseVersion: 'v1' }), Error, p);
  assert.throws(() => editKind({ ...gone(CLIP), staged: TOKEN }));
  assert.throws(() => editKind({ ...gone(CLIP), text: '' }));
  assert.throws(() => editKind({ ...gone(CLIP), baseVersion: 'v1' }));
});

// ---- the laptop's store, against a throwaway repository ----

const root = join(scratch, 'repo');
const git = (...args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const at = (p: string) => join(root, p);
const bytes = (n: number, seed = 0) => new Uint8Array(n).map((_, i) => (i * 7 + seed) % 256);

after(() => rmSync(scratch, { recursive: true, force: true }));
beforeEach(() => {
  rmSync(root, { recursive: true, force: true });
  mkdirSync(root);
  git('init', '--quiet');
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.com');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'core.autocrlf', 'false');
  mkdirSync(dirname(at(PAGE)), { recursive: true });
  writeFileSync(at(PAGE), 'old');
  git('add', '.');
  git('commit', '--quiet', '-m', 'start');
});

/** Saves a picture with a video in it, and returns what was written. */
async function withVideo(store: Laptop) {
  const files = { [STILL]: bytes(50, 1), [CLIP]: bytes(60, 2), [PART]: bytes(3000, 3), [PART2]: bytes(20, 4) };
  const edits: Edit[] = [{ path: PAGE, text: 'with a video', baseVersion: versionOf('old') }];
  for (const [path, b] of Object.entries(files)) edits.push(add(path, await store.stage(b)));
  await store.write(edits, 'Add a video');
  return files;
}

test('laptop: a video lands beside its picture in one commit, byte for byte', async () => {
  const files = await withVideo(new FsStore(root));
  for (const [path, b] of Object.entries(files)) assert.deepEqual(new Uint8Array(readFileSync(at(path))), b, path);
  assert.deepEqual(git('show', '--name-only', '--format=', 'HEAD').split('\n').sort(), [PAGE, ...Object.keys(files)].sort());
  assert.equal(git('status', '--porcelain'), '');
});

test('laptop: a file already there is a conflict, and nothing is written', async () => {
  const store = new FsStore(root);
  await withVideo(store);
  const token = await store.stage(bytes(9, 9));
  await assert.rejects(store.write([add(`${PARTS}/02-new.mp4.p01`, token), add(PART, token)], 'again'), ConflictError);
  assert.equal(existsSync(at(`${PARTS}/02-new.mp4.p01`)), false);
});

test('laptop: a video’s files go in the same commit as the picture’s change; one already gone is no matter', async () => {
  const store = new FsStore(root);
  await withVideo(store);
  await store.write([
    { path: PAGE, text: 'no video', baseVersion: versionOf('with a video') },
    gone(CLIP), gone(PART), gone(PART2), gone(`${PARTS}/01-traffic.mp4.p03`),
  ], 'Remove it');
  assert.deepEqual([CLIP, PART, PART2, STILL].map((p) => existsSync(at(p))), [false, false, false, true]);
  assert.deepEqual(git('show', '--name-status', '--format=', 'HEAD').split('\n').sort(), [`D\t${CLIP}`, `D\t${PART}`, `D\t${PART2}`, `M\t${PAGE}`].sort());
  assert.equal(git('status', '--porcelain'), '');
});

test('laptop: with nothing left to do, nothing is committed', async () => {
  writeFileSync(at('half-done.txt'), 'someone else’s work');
  git('add', 'half-done.txt');
  await assert.rejects(new FsStore(root).write([gone(PART)], 'nothing'), /nothing to write/);
  assert.equal(git('log', '--format=%s'), 'start');
});

test('laptop: when the commit fails, removed videos come back byte for byte', async () => {
  const store = new FsStore(root);
  const files = await withVideo(store);
  mkdirSync(at('.git/hooks'), { recursive: true });
  writeFileSync(at('.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const token = await store.stage(bytes(9, 9));
  await assert.rejects(store.write([
    { path: PAGE, text: 'no video', baseVersion: versionOf('with a video') }, gone(CLIP), gone(PART), add(`${DIR}/02-b-clip.mp4`, token),
  ], 'Remove it'));
  for (const [path, b] of Object.entries(files)) assert.deepEqual(new Uint8Array(readFileSync(at(path))), b, path);
  assert.equal(readFileSync(at(PAGE), 'utf8'), 'with a video');
  assert.equal(existsSync(at(`${DIR}/02-b-clip.mp4`)), false);
  assert.equal(git('status', '--porcelain'), '');
});

// ---- the hosted store, against a pretend GitHub ----

/** Answers as GitHub does for a repository holding `files`, and keeps every tree it is asked to make. */
function github(files: string[], read: (n: number) => { oid: string; text: string } = () => ({ oid: 'tip', text: 'old' })) {
  let asked = 0;
  const trees: { path: string; sha?: string | null; content?: string }[][] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const path = new URL(String(url)).pathname;
    const body = init?.body ? JSON.parse(String(init.body)) : null;
    const say = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
    if (path === '/graphql') {
      const none = { data: { repository: { ref: { target: { oid: 'tip', file: null } } } } };
      // Both as GitHub said them on 2026-12-30: a folder that isn't there, and a question it couldn't answer.
      if (body.variables.path === 'src/content/none') return say({ ...none, errors: [{ type: 'NOT_FOUND', path: ['repository', 'ref', 'target', 'file'], message: "Could not resolve file for path 'src/content/none'." }] });
      if (body.variables.path === 'src/content/down') return say({ data: null, errors: [{ message: 'Something went wrong while executing your query.' }] });
      const { oid, text } = read(asked += 1);
      return say({ data: { repository: { ref: { target: { oid, file: { object: { entries: [{ path: PAGE, object: { text } }] } } } } } } });
    }
    if (path.includes('/contents/')) {
      const dir = decodeURIComponent(path.split('/contents/')[1]);
      const names = files.filter((f) => f.slice(0, f.lastIndexOf('/')) === dir).map((f) => ({ type: 'file', name: f.slice(dir.length + 1) }));
      return names.length ? say(names) : say({ message: 'Not Found' }, 404);
    }
    if (path.endsWith('/git/trees')) { trees.push(body.tree); return say({ sha: 'tree' }); }
    if (path.endsWith('/git/commits')) return say({ sha: 'c0ffee0123' });
    if (path.includes('/git/commits/')) return say({ tree: { sha: 'base' } });
    if (path.includes('/git/refs/')) return say({});
    return say({ object: { sha: 'tip' } });
  }) as typeof fetch;
  return { trees, done: () => { globalThis.fetch = real; } };
}
const hosted = () => new GitHubStore({ token: 'x', repo: 'someone/somewhere', branch: 'main' });
const page: Edit = { path: PAGE, text: 'new', baseVersion: versionOf('old') };

test('hosted: a video is added by its upload’s name in the same tree as the picture', async () => {
  const gh = github([STILL]);
  try {
    await hosted().write([page, add(CLIP), add(PART)], 'Add a video');
    assert.deepEqual(gh.trees, [[
      { path: PAGE, mode: '100644', type: 'blob', content: 'new' },
      { path: CLIP, mode: '100644', type: 'blob', sha: TOKEN },
      { path: PART, mode: '100644', type: 'blob', sha: TOKEN },
    ]]);
    await assert.rejects(hosted().write([page, add(STILL)], 'again'), ConflictError);
  } finally { gh.done(); }
});

test('hosted: when somebody saves between the looks at two folders, what was looked at first is looked at again', async () => {
  const reel: Edit = { path: 'src/content/reels/some-trip.json', text: '{}', baseVersion: null };
  // They changed the page: nothing may be written over it.
  const over = github([], (n) => (n === 1 ? { oid: 'tip', text: 'old' } : { oid: 'later', text: 'theirs' }));
  try {
    await assert.rejects(hosted().write([page, reel], 'Both'), ConflictError);
    assert.deepEqual(over.trees, []);
  } finally { over.done(); }
  // They changed something else: both go in, once.
  const beside = github([], (n) => ({ oid: n === 1 ? 'tip' : 'later', text: 'old' }));
  try {
    await hosted().write([page, reel], 'Both');
    assert.deepEqual(beside.trees.map((t) => t.map((f) => f.path)), [[PAGE, reel.path]]);
  } finally { beside.done(); }
  // And it never settles: it says so, and writes nothing.
  const restless = github([], (n) => ({ oid: `tip-${n}`, text: 'old' }));
  try {
    await assert.rejects(hosted().write([page, reel], 'Both'), /kept changing/);
    assert.deepEqual(restless.trees, []);
  } finally { restless.done(); }
});

test('hosted: a video’s files are removed when they are there, and left alone when they aren’t', async () => {
  const gh = github([STILL, CLIP, PART]);
  try {
    await hosted().write([page, gone(CLIP), gone(PART), gone(PART2)], 'Remove it');
    assert.deepEqual(gh.trees[0].slice(1), [
      { path: CLIP, mode: '100644', type: 'blob', sha: null },
      { path: PART, mode: '100644', type: 'blob', sha: null },
    ]);
    await assert.rejects(hosted().write([gone(PART2)], 'nothing'), /nothing to write/);
    assert.equal(gh.trees.length, 1);
  } finally { gh.done(); }
});

test('hosted: a folder that isn’t there is said as the laptop says it, and GitHub being down is not taken for one', async () => {
  const gh = github([]);
  const code = (e: unknown) => (e as NodeJS.ErrnoException).code;
  try {
    await assert.rejects(hosted().list('src/content/none', '.json'), (e) => code(e) === 'ENOENT');
    await assert.rejects(new FsStore(root).list('src/content/none', '.json'), (e) => code(e) === 'ENOENT');
    await assert.rejects(hosted().list('src/content/down', '.json'), (e) => code(e) !== 'ENOENT' && /GraphQL/.test(String(e)));
  } finally { gh.done(); }
});
