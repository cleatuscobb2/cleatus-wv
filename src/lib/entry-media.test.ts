import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { firstStill, mediaIn } from './entry-media.ts';

test('the photographs and videos in a text, in order', () => {
  const body = 'Hello.\n\n<Photo src="/photos/t/e/01-a.jpg" alt="A > b" caption=\'The "big" one\' size="small" />\n\nThen\n\n<Video src="/photos/t/e/02-b.jpg" caption="" />\n';
  const found = mediaIn(body);
  assert.deepEqual(found.map(({ kind, src, caption, size }) => ({ kind, src, caption, size })), [
    { kind: 'Photo', src: '/photos/t/e/01-a.jpg', caption: 'The "big" one', size: 'small' },
    { kind: 'Video', src: '/photos/t/e/02-b.jpg', caption: '', size: '' },
  ]);
  for (const m of found) assert.match(body.slice(m.start, m.end), new RegExp(`^<${m.kind} .*/>$`));
});

test('nothing else is taken for one', () => {
  assert.deepEqual(mediaIn('<PhotoPair shots="x" /> <Videos src="a" /> <Aside term="Photo">a Video</Aside> <video src="x">'), []);
  // A quote left open while typing stops at the end of its line, so the next one is still found.
  assert.equal(mediaIn('<Photo src="/photos/a\n\n<Video src="/photos/t/e/02-b.jpg" />').at(-1)?.src, '/photos/t/e/02-b.jpg');
});

test('an entry’s first photograph can be a video’s still', () => {
  assert.equal(firstStill('<Video src="/photos/t/e/01-b.jpg" />\n\n<Photo src="/photos/t/e/02-a.jpg" />'), '/photos/t/e/01-b.jpg');
  assert.equal(firstStill('Words alone.'), null);
  assert.equal(firstStill(undefined), null);
});

test('every entry on the site still leads with the photograph it did', () => {
  const root = new URL('../content/entries/', import.meta.url);
  let seen = 0;
  for (const f of readdirSync(root, { recursive: true }) as string[]) {
    if (!f.endsWith('.mdx')) continue;
    const body = readFileSync(new URL(f.replace(/\\/g, '/'), root), 'utf8');
    if (body.includes('<Video')) continue;
    assert.equal(firstStill(body), body.match(/<Photo src="([^"]+)"/)?.[1] ?? null, f);
    seen++;
  }
  assert.ok(seen > 250);
});
