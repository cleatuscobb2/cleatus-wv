import { test } from 'node:test';
import assert from 'node:assert/strict';
import { published, storyExcerpt, updateHtml, pictureHref, mapPhoto, type Picture } from './pictures.ts';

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

const placed = (data: Record<string, unknown>, body = 'The story.') => {
  const base = pic('hanoi', '2024-03-05') as unknown as { id: string; body: string; data: Record<string, unknown> };
  return { ...base, body, data: { ...base.data, ...data } } as unknown as Picture;
};

test('mapPhoto returns null without a position', () => {
  assert.equal(mapPhoto(placed({}), () => undefined), null);
  assert.equal(mapPhoto(placed({ location: { name: 'Hanoi' } }), () => undefined), null);
});

test('mapPhoto links to the picture page and joins two authors as "Andy & Beth"', () => {
  const m = mapPhoto(placed({ authors: ['andy', 'beth'], location: { name: 'Hanoi', lat: 21.03, lng: 105.85 } }), () => undefined)!;
  assert.equal(m.author, 'Andy & Beth');
  assert.deepEqual(m.link, { href: '/pictures/hanoi/', title: 'hanoi' });
  assert.equal(m.caption, 'The story.');
  assert.equal(m.when, '5 Mar 2024');
  assert.equal(m.place, 'Hanoi, Vietnam');
  assert.equal(m.lat, 21.03);
  assert.equal(m.media[0].src, '/photos/pictures/x/01-a.jpg');
  assert.equal(mapPhoto(placed({ authors: ['beth'], location: { name: 'Vietnam', lat: 21.03, lng: 105.85 } }), () => undefined)!.place, 'Vietnam');
  assert.equal(mapPhoto(placed({ location: { name: 'Open sea', lat: 0, lng: -30 } }), () => undefined)!.place, 'Open sea');
});

test('a place that already names its country is not given it twice', () => {
  const at = (name: string) => mapPhoto(placed({ location: { name, lat: 21.03, lng: 105.85 } }), () => undefined)!.place;
  assert.equal(at('Hanoi, Vietnam'), 'Hanoi, Vietnam');
  assert.equal(at('Hanoi, vietnam'), 'Hanoi, vietnam');
  assert.equal(at('Little Vietnam'), 'Little Vietnam, Vietnam');
});

test('mapPhoto passes on that a picture was chosen for the globe', () => {
  const location = { name: 'Hanoi', lat: 21.03, lng: 105.85 };
  assert.equal(mapPhoto(placed({ location, onGlobe: true }), () => undefined)!.pin, true);
  assert.ok(!('pin' in mapPhoto(placed({ location }), () => undefined)!));
});

test('mapPhoto gives a video as its full file, its still and its clip, and leaves a photo alone', () => {
  const stem = 'pictures/hanoi/01-traffic';
  const video = { src: `/video/${stem}.mp4`, clip: `/photos/${stem}-clip.mp4`, secs: 12, bytes: 2392018, parts: 1, sound: true };
  const m = mapPhoto(placed({
    location: { name: 'Hanoi', lat: 21.0285, lng: 105.8542 },
    photos: [
      { src: `/photos/${stem}.jpg`, w: 1280, h: 720, caption: '', video },
      { src: '/photos/pictures/hanoi/02-lake.jpg', w: 1280, h: 960, caption: '' },
    ],
  }), () => undefined)!;
  assert.deepEqual(m.media, [
    { src: video.src, thumb: `/photos/${stem}.jpg`, poster: `/photos/${stem}.jpg`, clip: video.clip, video: true },
    { src: '/photos/pictures/hanoi/02-lake.jpg', thumb: '/photos/pictures/hanoi/02-lake.jpg' },
  ]);
});

test('mapPhoto says when a video has no sound, so the map does not promise any', () => {
  const stem = 'pictures/hanoi/01-traffic';
  const video = { src: `/video/${stem}.mp4`, clip: `/photos/${stem}-clip.mp4`, secs: 5, bytes: 934305, parts: 1, sound: false };
  const m = mapPhoto(placed({
    location: { name: 'Hanoi', lat: 21.0285, lng: 105.8542 },
    photos: [{ src: `/photos/${stem}.jpg`, w: 1280, h: 720, caption: '', video }],
  }), () => undefined)!;
  assert.equal(m.media[0].silent, true);
});

test('storyExcerpt keeps text written with backslash escapes', () => {
  assert.equal(storyExcerpt('I \\<3 Lisbon \\> Porto'), 'I <3 Lisbon > Porto');
  assert.equal(storyExcerpt('snake\\_case and \\*stars\\* and a\\\\b'), 'snake_case and *stars* and a\\b');
});
