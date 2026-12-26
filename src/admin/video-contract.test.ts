/**
 * The page and the server, end to end, on a video.
 *
 * The editor's own code builds what a save sends (views/picture-form.ts) and the server's own
 * code decides what that save writes (picture.ts, receipt.ts). Each has its tests. This one
 * hands the first straight to the second, so a change to either side's idea of a video's shape
 * fails here and not on somebody's phone.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { edit, pictureNow, saveBody, start, type Act, type Editor, type PictureData } from './views/picture-form.ts';
import { PICTURE_SLUG, checkPicture, pictureEdits, readPicture, settleVideos, type PicturePhoto } from './picture.ts';
import { photoToken, readReceipt, signReceipt } from './receipt.ts';
import { checkFirst, checkWhole } from './mp4.ts';
import { PART_BYTES, partsOf, type VideoSent } from './video-rules.ts';

const HANOI = { name: 'Hanoi', lat: 21.0285, lng: 105.8542 };
const TOK = (n: number) => String(n).repeat(40).slice(0, 40);
/** What /api/admin/photo would have answered for a photograph, or a video's still. */
const PHOTO = (n: number) => signReceipt({ kind: 'photo', token: TOK(n), bytes: 5000, w: 320, h: 180 });
const fixture = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/video/${name}`, import.meta.url)));

const data = (over: Partial<PictureData> = {}, meta: Partial<PictureData['meta']> = {}): PictureData => ({
  hosted: true, isNew: true, slug: '', version: null, slugPattern: PICTURE_SLUG.source, taken: [],
  nextNumber: 1, noComponents: '',
  meta: { title: '', date: '2026-12-26', authors: ['andy'], tags: [], location: HANOI, trip: null, photos: [], updates: [], draft: false, ...meta },
  body: '', problems: { story: [], updates: [] }, tripCountries: {},
  ...over,
});
const run = (s: Editor, ...acts: Act[]) => acts.reduce(edit, s);

/** What /api/admin/video would have answered for a real file, cut in parts of `part` bytes. */
function uploaded(full: Uint8Array, clip: Uint8Array, part = PART_BYTES): VideoSent {
  assert.equal(checkWhole(clip).sound, false);
  const cuts = partsOf(full.length, part);
  const facts = checkFirst(full.subarray(cuts[0].start, cuts[0].end));
  return {
    clip: signReceipt({ kind: 'clip', token: TOK(2), bytes: clip.length }),
    parts: cuts.map((c, i) => (i === 0
      ? signReceipt({ kind: 'first', token: TOK(3), bytes: c.end - c.start, ...facts })
      : signReceipt({ kind: 'rest', token: TOK(3 + i), bytes: c.end - c.start }))),
  };
}

/** The server's half of a save, as api/picture.ts strings it together. */
function serverSave(body: ReturnType<typeof saveBody>, current: { text: string; version: string } | null) {
  const sent = JSON.parse(JSON.stringify(body)) as typeof body; // as it arrives: through JSON
  const checked = checkPicture(sent.picture, { slug: sent.slug, tripIds: [] });
  assert.deepEqual(checked.problems, []);
  const was: PicturePhoto[] = current ? readPicture(current.text).meta.photos : [];
  const settled = settleVideos({
    photos: checked.meta.photos, sent: (sent.picture as { photos?: unknown }).photos, was, staged: sent.staged, open: readReceipt,
  });
  const plan = pictureEdits({
    slug: sent.slug, meta: { ...checked.meta, photos: settled.photos }, body: checked.body,
    current, version: sent.version, staged: sent.staged, openPhoto: photoToken, videos: settled.files,
  });
  assert.ok('edits' in plan);
  return { plan, photos: settled.photos, files: settled.files };
}

test('a new picture with a video: what the page sends is what the server writes', () => {
  const full = fixture('full.mp4');
  const clip = fixture('clip.mp4');
  // Small parts, so this little file travels in several as a long video does.
  const sent = uploaded(full, clip, 100_000);
  assert.equal(sent.parts.length, 3);

  const s = run(start(data(), []),
    { do: 'title', value: 'Traffic in Hanoi' },
    { do: 'uploadedVideo', file: 'IMG 0042.MOV', w: 320, h: 180, url: 'blob:x', token: PHOTO(1), secs: 2, soundLost: false, sent },
    { do: 'uploaded', file: 'lake.jpg', w: 2000, h: 1500, url: 'blob:y', token: PHOTO(9), day: null });
  const body = saveBody(s, pictureNow(s, HANOI), null, null);
  const { plan, photos } = serverSave(body, null);

  const stem = `pictures/${s.slug}/01-img-0042`;
  assert.deepEqual(photos[0].video, {
    src: `/video/${stem}.mp4`, clip: `/photos/${stem}-clip.mp4`, secs: 2, bytes: full.length, parts: 3, sound: true,
  });
  assert.equal(photos[1].video, undefined);

  const files = plan.edits.map((e) => [e.path, 'staged' in e ? e.staged : 'text' in e ? 'text' : 'remove']);
  assert.deepEqual(files, [
    [`src/content/pictures/${s.slug}.mdx`, 'text'],
    [`assets/photos/${stem}.jpg`, TOK(1)],
    [`assets/photos/pictures/${s.slug}/02-lake.jpg`, TOK(9)],
    [`assets/photos/${stem}-clip.mp4`, TOK(2)],
    [`assets/video/${stem}.mp4.p01`, TOK(3)],
    [`assets/video/${stem}.mp4.p02`, TOK(4)],
    [`assets/video/${stem}.mp4.p03`, TOK(5)],
  ]);
  assert.match(plan.message, /\+1 photo, \+1 video/);

  // The file it writes reads back with the video on it, and none of the receipts.
  const text = (plan.edits[0] as { text: string }).text;
  assert.deepEqual(readPicture(text).meta.photos, photos);
  for (const receipt of [sent.clip, sent.parts[0], PHOTO(1), PHOTO(9)]) assert.ok(!text.includes(receipt));
});

test('editing a picture that has a video: the page sends nothing about it and the server keeps it', () => {
  const full = fixture('full.mp4');
  const first = run(start(data(), []),
    { do: 'title', value: 'Traffic in Hanoi' },
    { do: 'uploadedVideo', file: 'clip.mov', w: 320, h: 180, url: 'blob:x', token: PHOTO(1), secs: 2, soundLost: false, sent: uploaded(full, fixture('clip.mp4')) });
  const saved = serverSave(saveBody(first, pictureNow(first, HANOI), null, null), null);
  const text = (saved.plan.edits[0] as { text: string }).text;
  const stored = { text, version: 'v2' };

  // The editor opens the saved picture, as pages/picture.astro hands it over.
  const { meta, body } = readPicture(text);
  const opened = start(data({ isNew: false, slug: first.slug, version: 'v2', nextNumber: 2, body }, meta), []);
  const recaptioned = run(opened, { do: 'caption', key: opened.photos[0].key, value: 'Rush hour' });
  const sentBody = saveBody(recaptioned, pictureNow(recaptioned, HANOI), null, 'v2');
  assert.equal(JSON.stringify(sentBody).includes('"video"'), false);

  const again = serverSave(sentBody, stored);
  assert.deepEqual(again.photos[0].video, saved.photos[0].video);
  assert.equal(again.photos[0].caption, 'Rush hour');
  assert.deepEqual(again.plan.edits.map((e) => e.path), [`src/content/pictures/${first.slug}.mdx`]);

  // Taken off the list: its clip and its part go from the repository in the same save.
  const emptied = run(opened,
    { do: 'uploaded', file: 'lake.jpg', w: 2000, h: 1500, url: 'blob:y', token: PHOTO(9), day: null },
    { do: 'remove', index: 0 });
  const gone = serverSave(saveBody(emptied, pictureNow(emptied, HANOI), null, 'v2'), stored);
  const stem = `pictures/${first.slug}/01-clip`;
  assert.deepEqual(gone.plan.edits.filter((e) => 'remove' in e).map((e) => e.path), [
    `assets/photos/${stem}-clip.mp4`, `assets/video/${stem}.mp4.p01`,
  ]);
  assert.match(gone.plan.message, /−1 video/);
});
