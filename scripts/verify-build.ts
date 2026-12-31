/**
 * Runs inside `npm run build`, after `npm run routes`.
 *
 * The admin is built (Phase B), but only ever as server code that checks the
 * session on every request. What must never happen is an admin page landing in
 * the public static files, where it would be served to anyone with no check at
 * all. This fails the build if:
 *
 *   - any admin or API path exists as a static file
 *   - a sitemap lists /admin or /api
 *   - an admin or API path is not routed to the server function
 *   - a static HTML page carries the admin's request header (i.e. admin markup)
 *   - a static HTML page links to /admin (the owners' Edit button must build its
 *     address in the browser, so no crawler is ever pointed at the admin)
 *   - a public page loads React, inline or through any /_astro chunk it reaches
 *     (React draws the admin and nothing else), or the check can no longer see React
 *   - the analytics dev fixture reaches /_astro
 *   - a trip's page breaks a promise about its reel: the still comes first, every file is
 *     there, and the video's address is only named, so nobody pays for it before the page is up
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { closureOf, hasReact, jsRefs, staticImports } from '../src/admin/public-bundle.ts';
import { FIXTURE_MARKER } from '../src/admin/analytics/dev/fixture.ts';
import { reelProblems } from '../src/lib/reel.ts';

const OUT = '.vercel/output';
const STATIC = join(OUT, 'static');
const problems: string[] = []; // the admin reaching the static files
const bundle: string[] = []; // React or the dev fixture reaching what public pages load
/** The trips whose reel has a flight in it: their pages have to say that AI made it. */
const REELS = 'src/content/reels';
const flown = new Set((existsSync(REELS) ? readdirSync(REELS) : []).filter((f) => f.endsWith('.json') && /"join":\s*"fly"/.test(readFileSync(join(REELS, f), 'utf8'))).map((f) => f.slice(0, -5)));
const reels: string[] = []; // a trip's reel that would hold up its page, or isn't all there

if (!existsSync(STATIC)) {
  console.error(`verify-build: ${STATIC} is missing — did the Vercel adapter run?`);
  process.exit(1);
}

// The position check asks which country a point is in; without the outlines beside
// the function it would fail on the live site only.
const ATLAS = join(OUT, 'functions', '_render.func', 'node_modules', 'world-atlas', 'countries-50m.json');
if (!existsSync(ATLAS)) problems.push(`${ATLAS} is missing — the admin's position check would fail when deployed`);

for (const p of ['admin', 'api']) {
  if (existsSync(join(STATIC, p))) problems.push(`static/${p}/ exists — admin would be public and unauthenticated`);
}

for (const f of readdirSync(STATIC).filter((f) => /^sitemap.*\.xml$/.test(f))) {
  if (/\/(admin|api)\b/.test(readFileSync(join(STATIC, f), 'utf8'))) problems.push(`${f} lists an /admin or /api URL`);
}

// Every injected admin path must go to the function, where the session check lives.
const routes: { src?: string; dest?: string; has?: unknown[] }[] = JSON.parse(readFileSync(join(OUT, 'config.json'), 'utf8')).routes;
const expected = [
  '/admin', '/admin/curate', '/admin/verify', '/admin/trips', '/admin/trips/japan-2022',
  '/admin/entries', '/admin/entry/japan-2022/all-food-122822', '/api/admin/preview', '/api/admin/grammar', '/api/admin/position', '/api/admin/entry',
  '/admin/new', '/api/admin/new', '/api/admin/photo', '/api/admin/picture', '/api/admin/video', '/admin/places', '/api/admin/places', '/admin/analytics', '/api/admin/analytics', '/api/pulse', '/admin/readers', '/api/hit', '/admin/comments', '/api/admin/comments', '/api/comment',
  '/api/admin/curate', '/api/admin/trip', '/api/admin/reel', '/api/auth/request', '/api/auth/verify', '/api/auth/signout',
];
for (const path of expected) {
  // Rules that only apply on another host (the old vercel.app address, which
  // just forwards to the real domain) are not what a request here meets.
  const r = routes.find((r) => r.src && !r.has && new RegExp(r.src).test(path));
  if (!r || r.dest !== '_render') problems.push(`${path} is not routed to the server function`);
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)],
  );
}
const htmlFiles = walk(STATIC).filter((f) => f.endsWith('.html'));
for (const f of htmlFiles) {
  const html = readFileSync(f, 'utf8');
  if (html.includes('x-cleatus-admin')) problems.push(`${f} contains admin markup`);
  for (const p of reelProblems(html, (path) => existsSync(join(STATIC, path)), flown.has(relative(STATIC, dirname(f))))) reels.push(`${f} ${p}`);
  // A drawing worked out from no data is megabytes of "NaN" that every reader downloads and nobody sees.
  if (/\b(?:d|points|cx|cy|x|y|transform)="[^"]*NaN/.test(html)) problems.push(`${f} has a drawing with NaN in it`);
  // Attributes only: the Edit button's own script names /admin, and is meant to.
  const markup = html.replace(/<script\b[\s\S]*?<\/script>/gi, '');
  // The path alone or on the site's own address; `/admin` exactly, so a page called /administration is fine.
  if (/<[a-z][^<>]*\s(?:href|action|formaction|src|srcset|poster)\s*=\s*["']?(?:(?:https?:)?\/\/(?:www\.)?cleatusandthewestvirginian\.com)?\/admin(?=[\/"'?#\s>]|$)/i.test(markup)) {
    problems.push(`${f} links to /admin`);
  }
}

// React is for the admin only (server routes, so none of their HTML is in STATIC).
// No public page may load it, directly or through any chunk it imports.
const ASTRO = join(STATIC, '_astro');
const assets: ReadonlySet<string> = new Set(existsSync(ASTRO) ? readdirSync(ASTRO).filter((f) => /\.m?js$/.test(f)) : []);
const texts = new Map<string, string>();
const read = (name: string): string => {
  let t = texts.get(name);
  if (t === undefined) texts.set(name, (t = readFileSync(join(ASTRO, name), 'utf8')));
  return t;
};
const reactFiles = new Set([...assets].filter((n) => hasReact(read(n))));
// The dev fixture is for `astro dev ?fixture=1` only; pickSource's import.meta.env.DEV
// branch must drop it from the build. Check every /_astro file, not just scripts.
if (existsSync(ASTRO)) {
  for (const name of readdirSync(ASTRO)) {
    if (readFileSync(join(ASTRO, name)).includes(FIXTURE_MARKER)) bundle.push(`/_astro/${name} contains the analytics dev fixture`);
  }
}
if (!reactFiles.size) bundle.push("no React found in /_astro: the public-bundle check can't see React (did its markers change?)");

const closures = new Map<string, Set<string>>();
const checked = new Set<string>();
let pagesWithScripts = 0;
for (const f of htmlFiles) {
  const html = readFileSync(f, 'utf8');
  if (hasReact(html)) { bundle.push(`${f} has React inline`); continue; }
  const refs = jsRefs(html, assets);
  if (!refs.length) continue;
  pagesWithScripts++;
  const key = refs.join(' ');
  let closure = closures.get(key);
  if (!closure) closures.set(key, (closure = closureOf(refs, read, assets)));
  for (const n of closure) checked.add(n);
  const hit = [...closure].sort().find((n) => reactFiles.has(n));
  if (hit) bundle.push(`${f} loads React through /_astro/${hit}`);
}
if (!pagesWithScripts) bundle.push('no public page loads an /_astro script: the public-bundle check found nothing to check');

if (problems.length) console.error(`verify-build: the admin is exposed in the build:\n  ${problems.join('\n  ')}`);
if (bundle.length) console.error(`verify-build: the public bundle check failed:\n  ${bundle.join('\n  ')}`);
if (reels.length) console.error(`verify-build: a trip's reel isn't right:\n  ${reels.join('\n  ')}`);
if (problems.length || bundle.length || reels.length) process.exit(1);
console.log(`verify-build: React reaches none of the ${htmlFiles.length} public pages (${checked.size} scripts checked) ✓`);

// The analytics island's initial JS (everything its entry imports statically, so not the
// lazy panels or MapLibre) must stay within 100,000 bytes gzip.
const entries = [...assets].filter((n) => /^(AnalyticsApp|client)\.[\w-]+\.m?js$/.test(n));
if (entries.length) {
  const island = new Set<string>();
  const todo = [...entries];
  while (todo.length) {
    const n = todo.pop()!;
    if (island.has(n)) continue;
    island.add(n);
    todo.push(...staticImports(read(n), assets));
  }
  const bytes = [...island].reduce((sum, n) => sum + gzipSync(read(n)).length, 0);
  const LIMIT = 100_000;
  const line = `analytics island ${bytes.toLocaleString('en-US')} bytes (${Math.round(bytes / 1024)} KB) gzip initial JS, limit ${LIMIT.toLocaleString('en-US')}`;
  if (bytes > LIMIT) {
    console.error(`verify-build: ${line} ✗ — lazy-load more of the page (React.lazy in AnalyticsApp.tsx)`);
    process.exit(1);
  }
  console.log(`verify-build: ${line} ✓`);
} else {
  console.error("verify-build: couldn't find the analytics island's chunks to measure");
  process.exit(1);
}
console.log('verify-build: admin is server-only, nothing of it in the static files ✓');
