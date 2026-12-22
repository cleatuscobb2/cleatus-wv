import { test } from 'node:test';
import assert from 'node:assert/strict';
import { published, storyExcerpt, updateHtml, pictureHref, type Picture } from './pictures.ts';

const pic = (id: string, date: string, draft = false) =>
  ({ id, body: '', data: { title: id, date: new Date(`${date}T00:00:00Z`), draft, photos: [{ src: '/photos/pictures/x/01-a.jpg', w: 1, h: 1, caption: '' }], tags: [], authors: ['andy'], updates: [] } }) as unknown as Picture;

test('published drops drafts and sorts newest first', () => {
  const out = published([pic('a', '2020-01-01'), pic('b', '2022-05-05'), pic('c', '2024-01-01', true), pic('d', '2021-03-03')]);
  assert.deepEqual(out.map((p) => p.id), ['b', 'd', 'a']);
});

test('pictureHref is /pictures/<id>/', () => {
  assert.equal(pictureHref(pic('sunset', '2020-01-01')), '/pictures/sunset/');
});

test('storyExcerpt strips Markdown and cuts at a word with an ellipsis', () => {
  const body = `**Bold** start of a [link](x) story ${'and then it keeps going on and on '.repeat(12)}`;
  const out = storyExcerpt(body);
  assert.ok(out.startsWith('Bold start of a link story'));
  assert.ok(out.length <= 160, String(out.length));
  assert.ok(out.endsWith('…'));
  assert.ok(!/[*\[\]()]/.test(out));
  assert.equal(storyExcerpt('Short one.'), 'Short one.');
});

test('updateHtml renders paragraphs and emphasis', () => {
  const html = updateHtml('One *two*\n\nThree');
  assert.ok(html.includes('<p>One <em>two</em></p>'), html);
  assert.ok(html.includes('<p>Three</p>'));
});
