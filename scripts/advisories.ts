/**
 * Save the State Department's current travel advisories:
 *
 *   npm run advisories
 *
 * Writes src/data/advisories-snapshot.json, and prints what changed since the
 * last copy (a level that moved, an advisory added or dropped). A GitHub Action
 * (.github/workflows/advisories.yml) runs this every morning and commits the
 * result, which also rebuilds the site, so the map is never more than a day
 * behind. The build itself reads the live feed (src/pages/advisories.json.ts)
 * and falls back to this copy only if travel.state.gov is down.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fetchFeed, type Advisory } from '../src/lib/advisories.ts';

const FILE = new URL('../src/data/advisories-snapshot.json', import.meta.url);

const feed = await fetchFeed(20_000);
if (!feed) {
  console.error('advisories: the feed could not be read; the saved copy is unchanged');
  process.exit(1);
}

const before: Advisory[] = await readFile(FILE, 'utf8').then((t) => JSON.parse(t).list).catch(() => []);
const was = new Map(before.map((a) => [a.name, a.level]));
const now = new Map(feed.list.map((a) => [a.name, a.level]));
const changes = [
  ...feed.list.filter((a) => was.has(a.name) && was.get(a.name) !== a.level).map((a) => `${a.name}: level ${was.get(a.name)} → ${a.level}`),
  ...feed.list.filter((a) => !was.has(a.name)).map((a) => `${a.name}: new, level ${a.level}`),
  ...before.filter((a) => !now.has(a.name)).map((a) => `${a.name}: no longer listed`),
];

await writeFile(FILE, `${JSON.stringify(feed, null, 1)}\n`);
const by = [1, 2, 3, 4].map((l) => feed.list.filter((a) => a.level === l).length);
console.log(`${feed.list.length} advisories as of ${feed.asOf} (levels 1–4: ${by.join(' / ')})`);
console.log(changes.length ? changes.join('\n') : 'No level changed since the last check.');
