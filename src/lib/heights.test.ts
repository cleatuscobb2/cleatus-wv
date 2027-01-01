import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

/** The number on `key: 1234` in a file's frontmatter, or 0. */
const num = (file: string, key: string): number =>
  Number(readFileSync(file, 'utf8').split(/^---$/m)[1]?.match(new RegExp(`^\\s+${key}: (\\d+)\\s*$`, 'm'))?.[1] ?? 0);

const trips = readdirSync('src/content/trips').filter((f) => f.endsWith('.mdx')).map((f) => {
  const dir = `src/content/entries/${f.slice(0, -4)}`;
  const entries = existsSync(dir) ? readdirSync(dir).filter((e) => e.endsWith('.mdx')) : [];
  return {
    id: f.slice(0, -4),
    stated: num(`src/content/trips/${f}`, 'maxElevationFt'),
    climbed: Math.max(0, ...entries.map((e) => num(`${dir}/${e}`, 'elevationHighFt'))),
  };
});

test("a trip's high point is the highest of its entries", () => {
  for (const t of trips) assert.equal(t.stated, t.climbed, t.id);
});

test('Kilimanjaro, Gondogoro La, then Thorong La', () => {
  const high = [...trips].sort((a, b) => b.climbed - a.climbed).slice(0, 3);
  assert.deepEqual(high.map((t) => [t.id, t.climbed]), [
    ['africa-and-egypt-2018', 19341],
    ['k2pakistanseasia2024', 18500],
    ['nepal-tibet-india-golden-triangle-2015', 17769],
  ]);
});
