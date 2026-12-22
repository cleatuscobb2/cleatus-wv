import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

// Reader text (paths, titles, referrers, searches, cities) is text, never HTML.
const DIR = 'src/admin/analytics';
const BANNED = ['dangerouslySetInnerHTML', 'innerHTML', 'outerHTML', 'insertAdjacentHTML', 'setHTML('];
const SELF = 'no-html.test.ts';

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)],
  );
}

test('no file under src/admin/analytics writes HTML', () => {
  const files = walk(DIR).filter((f) => /\.tsx?$/.test(f) && !f.endsWith(SELF));
  assert.ok(files.length > 0, 'found no files to check');
  const hits: string[] = [];
  for (const f of files) {
    const text = readFileSync(f, 'utf8');
    for (const word of BANNED) if (text.includes(word)) hits.push(`${f}: ${word}`);
  }
  assert.deepEqual(hits, []);
});
