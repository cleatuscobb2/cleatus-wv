/**
 * Save the State Department's current travel advisories as the fallback copy
 * the map uses when the live feed can't be reached at build time:
 *
 *   npm run advisories
 *
 * Writes src/data/advisories-snapshot.json. The build itself always tries the
 * live feed first (src/pages/advisories.json.ts), so this only matters for
 * builds that happen while travel.state.gov is down.
 */
import { writeFile } from 'node:fs/promises';
import { fetchFeed } from '../src/lib/advisories.ts';

const feed = await fetchFeed(20_000);
if (!feed) {
  console.error('advisories: the feed could not be read; the saved copy is unchanged');
  process.exit(1);
}
await writeFile(new URL('../src/data/advisories-snapshot.json', import.meta.url), `${JSON.stringify(feed, null, 1)}\n`);
const by = [1, 2, 3, 4].map((l) => feed.list.filter((a) => a.level === l).length);
console.log(`advisories: ${feed.list.length} saved, as of ${feed.asOf} (levels 1–4: ${by.join(' / ')})`);
