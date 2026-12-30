import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBody, joinEntry, renderPreview, splitEntry } from './mdx.ts';

const STILL = '/photos/t/e/02-boats.jpg';
const said = (body: string) => checkBody(body).problems.map((p) => p.message).join(' ');

test('an entry can hold a video, and its import line is written for it', () => {
  const { problems, components } = checkBody(`Words.\n\n<Video src="${STILL}" caption="The boats" size="small" />\n`);
  assert.deepEqual(problems, []);
  assert.deepEqual(components, ['Video']);
  const text = joinEntry('---\ntitle: "x"\n---\n', `<Video src="${STILL}" />`, ['Video', 'Photo']);
  assert.match(text, /^import Photo from '..\/..\/..\/components\/Photo.astro';\nimport Video from '..\/..\/..\/components\/Video.astro';$/m);
  assert.deepEqual(splitEntry(text).imported, ['Photo', 'Video']);
  assert.equal(splitEntry(text).body, `<Video src="${STILL}" />\n`);
});

test('a video is named by its still, and by nothing else', () => {
  for (const src of ['/video/t/e/02-boats.mp4', '/photos/t/e/02-boats-clip.mp4', '/photos/t/02-boats.jpg', '/photos/../secret/01-a.jpg', 'https://elsewhere.example/01-a.jpg', '/photos/t/e/boats.jpg']) {
    assert.match(said(`<Video src="${src}" />`), /still/, src);
  }
  assert.match(said('<Video caption="x" />'), /needs src/);
  assert.match(said(`<Video src="${STILL}" autoplay="yes" />`), /doesn't have a "autoplay"/);
  assert.match(said(`<Video src="${STILL}" size="huge" />`), /must be one of/);
  assert.match(said(`<Video src="${STILL}">words</Video>`), /inside/);
  assert.match(said(`<video src="${STILL}" />`), /HTML tags/);
});

test('the preview shows a video as its still, marked as one to play', () => {
  const html = renderPreview(checkBody(`<Video src="${STILL}" caption="The boats" size="medium" />`).tree!);
  assert.match(html, /^<figure class="photo photo--medium photo--video"><span class="photo__still"><img [^>]*src="\/photos\/t\/e\/02-boats\.jpg"[^>]*><\/span><figcaption>The boats<\/figcaption><\/figure>$/);
  assert.doesNotMatch(html, /<video/);
  // A photograph is drawn just as it was.
  assert.match(renderPreview(checkBody(`<Photo src="${STILL}" />`).tree!), /^<figure class="photo photo--wide"><img [^>]*><\/figure>$/);
});
