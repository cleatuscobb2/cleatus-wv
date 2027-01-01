import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { COUNTRY_NAMES } from '../data/trip-meta.ts';
import { DIVES } from '../data/dives.ts';
import { KINDS, WILDLIFE, type Sighting } from '../data/wildlife.ts';
import { sitePhotos, type EntryLike, type PostLike } from './site-photo.ts';
import { captionWords, countAll, gallery } from './wildlife.ts';

const posts: PostLike[] = JSON.parse(readFileSync('src/content/instagram/posts.json', 'utf8'));
const entries = new Map<string, EntryLike>();
for (const trip of readdirSync('src/content/entries', { withFileTypes: true }).filter((d) => d.isDirectory())) {
  for (const f of readdirSync(`src/content/entries/${trip.name}`).filter((x) => x.endsWith('.mdx'))) {
    const body = readFileSync(`src/content/entries/${trip.name}/${f}`, 'utf8');
    if (/^draft:\s*true\s*$/m.test(body)) continue;
    entries.set(`${trip.name}/${f.slice(0, -4)}`, { date: body.match(/^date:\s*"?([\d-]+)/m)?.[1] ?? '', title: 'x', body });
  }
}
const find = sitePhotos(posts, entries, new Map());

test('every picture in the gallery is a file, and published somewhere on the site', () => {
  for (const s of WILDLIFE) {
    assert.ok(existsSync(`assets${s.photo}`), `${s.name}: no file ${s.photo}`);
    assert.ok(find(s.photo), `${s.name}: ${s.photo} isn't in a post or a published entry`);
  }
  for (const ph of DIVES.flatMap((p) => p.photos)) assert.ok(find(ph.src), ph.src);
});

test('no picture is there twice, and every one is filled in', () => {
  const srcs = WILDLIFE.map((s) => s.photo);
  assert.deepEqual(srcs.filter((s, i) => srcs.indexOf(s) !== i), []);
  for (const s of WILDLIFE) {
    assert.ok(s.kind in KINDS && s.name && s.place, JSON.stringify(s));
    assert.ok(COUNTRY_NAMES[s.country], `${s.name}: ${s.country}`);
  }
});

const simple = (x: string) => x.toLowerCase().replace(/[^a-z]/g, '');
const captionOf = (s: Sighting) => simple(posts.find((p) => p.media.some((m) => m.src === s.photo))?.caption ?? '');

test('every animal has a Latin name', () => {
  // "Neon green algae" is under the water, but no animal.
  const without = WILDLIFE.filter((s) => s.kind !== 'plants' && !s.latin).map((s) => s.name);
  assert.deepEqual(without, ['Neon green algae']);
  for (const s of WILDLIFE) {
    for (const latin of s.latin?.split(', ') ?? []) assert.match(latin, /^[A-Z][a-z]+( [a-z]+){0,2}$/, s.name);
    // Only a Latin name can have been worked out from the photo.
    assert.ok(s.latin || !s.byEye, s.name);
  }
});

test('the same Latin name is never two different animals', () => {
  // A family or a genus can hold several; a species is one.
  const plain = (name: string) => name.toLowerCase().replace(/[^a-z ]/g, '').split(' ');
  const first = new Map<string, string[]>();
  for (const s of WILDLIFE.filter((x) => x.latin?.includes(' ') && !x.latin.includes(','))) {
    const before = first.get(s.latin!);
    if (!before) { first.set(s.latin!, plain(s.name)); continue; }
    assert.ok(plain(s.name).some((w) => before.some((b) => b.replace(/s$/, '') === w.replace(/s$/, ''))), `${s.latin}: ${s.name} / ${before.join(' ')}`);
  }
});

test('a name taken from his caption is in it, and so are the few words quoted from one', () => {
  for (const s of WILDLIFE.filter((x) => x.said)) assert.ok(captionOf(s).includes(simple(s.said!)), `${s.name}: "${s.said}" isn't in the caption`);
  for (const s of WILDLIFE.filter((x) => x.latin && !x.byEye)) {
    const caption = captionOf(s);
    for (const latin of s.latin!.split(', ')) {
      // His slips, put right here: "Panthers leo", "Platelea alba".
      const said = { 'Panthera leo': 'Panthers leo', 'Platalea alba': 'Platelea Alba' }[latin] ?? latin;
      assert.ok(caption.includes(simple(said)), `${s.name}: "${latin}" isn't in the caption`);
    }
  }
});

test('a photo goes from the gallery when its post or entry does, or when it is taken out of the entry', () => {
  const post: PostLike = { id: 'p', date: '2018-10-24', caption: '', media: [{ src: '/photos/instagram/p/1.jpg', thumb: '/photos/instagram/p/1-thumb.jpg' }] };
  const entry: EntryLike = { date: '2018-10-12', title: 'Gorillas', body: '<Photo src="/photos/africa/gorillas/01-a.jpg" />' };
  const list = [
    { kind: 'birds', name: 'A', place: 'X', country: 'KE', photo: '/photos/instagram/p/1.jpg' },
    { kind: 'mammals', name: 'B', place: 'Y', country: 'UG', photo: '/photos/africa/gorillas/01-a.jpg' },
  ] as const;
  const groups = (p: PostLike[], e: [string, EntryLike][]) => gallery(sitePhotos(p, new Map(e), new Map([['africa', 'Africa']])), [...list]);
  const both = groups([post], [['africa/gorillas', entry]]);
  assert.deepEqual(both.map((g) => g.kind), ['mammals', 'birds']);
  assert.deepEqual(both[0].items[0].pic.from, { href: '/africa/gorillas/', title: 'Gorillas' });
  assert.deepEqual(countAll(both), { photos: 2, countries: 2 });
  assert.deepEqual(groups([], [['africa/gorillas', entry]]).map((g) => g.kind), ['mammals']);
  assert.deepEqual(groups([post], []).map((g) => g.kind), ['birds']);
  assert.deepEqual(groups([post], [['africa/gorillas', { ...entry, body: 'No photo now.' }]]).map((g) => g.kind), ['birds']);
});

test('his few words for it are shown when his caption is no story', () => {
  const post: PostLike = { id: 'p', date: '2017-12-20', caption: 'Little dude #colombia', media: [{ src: '/photos/instagram/p/1.jpg', thumb: '/photos/instagram/p/1-thumb.jpg' }] };
  const toad = { kind: 'reptiles', name: 'Young toad', place: 'X', country: 'CO', photo: '/photos/instagram/p/1.jpg', said: 'Little dude' } as const;
  const words = (caption: string, s: Sighting) => gallery(sitePhotos([{ ...post, caption }], new Map(), new Map()), [s])[0].items[0].words;
  assert.equal(words(post.caption, toad), '“Little dude”');
  const story = 'This little dude sat still for a whole hour while we ate our lunch.';
  assert.equal(words(story, toad), story);
  assert.equal(words(post.caption, { ...toad, said: undefined }), '');
});

test('a video opens as a video, with its still', () => {
  const video = WILDLIFE.find((s) => s.photo.endsWith('.mp4'))!;
  const pic = find(video.photo)!;
  assert.ok(pic.poster?.endsWith('.jpg'));
  assert.ok(pic.thumb.endsWith('.jpg'));
  for (const s of WILDLIFE) assert.equal(Boolean(find(s.photo)!.poster), s.photo.endsWith('.mp4'), s.name);
});

test('captionWords drops the hashtags and the name, and nothing else', () => {
  const lions = 'These male lions can grow up to 550 lbs. Nothing messes with them.';
  assert.equal(captionWords(`Panthers leo (aka lion). ${lions} #serengeti #big5`), lions);
  assert.equal(captionWords(`Crested hawk-eagle (Nisaetus cirrhatus). ${lions} #borneo`, 'Nisaetus cirrhatus'), lions);
  assert.equal(captionWords(`Pig-tailed macaque (Macaca nemestrina) with baby. ${lions}`, 'Macaca nemestrina'), lions);
  // A bracket that isn't the animal's name is part of what he said.
  assert.equal(captionWords(`The town of Mto wa Mbu (Mosquito River). ${lions}`), `The town of Mto wa Mbu (Mosquito River). ${lions}`);
  assert.equal(captionWords(`${lions}\n#borneo #sabah #kinabatangan l`), lions);
  const tree = 'Adansonia digitata (aka Baobab) trees are unique living environments.';
  assert.equal(captionWords(`${tree} #baobab`, 'Adansonia digitata'), tree);
  // A hashtag the sentence can't do without keeps its word.
  assert.equal(captionWords('Caught this family a mongoose raiding a large termite mound in #tarangire #eastafrica'), 'Caught this family a mongoose raiding a large termite mound in Tarangire.');
  assert.equal(captionWords('Delighted to see them after such a long wait in the #ngorongorocrater. #birds'), 'Delighted to see them after such a long wait in the Ngorongoro Crater.');
  assert.equal(captionWords('Out on the water before it was even light that day. #norway🇳🇴 #lofoten'), 'Out on the water before it was even light that day.');
  assert.equal(captionWords('So happy to get the chance to see these guys with @liztiz_wv.'), 'So happy to get the chance to see these guys with Beth.');
  // Only a label: the name under the picture says it already.
  assert.equal(captionWords('Wood duck (Aix Sponsa)'), '');
  assert.equal(captionWords(''), '');
});

test('a caption shared by a whole set of photos is not put on one of them', () => {
  const shared = posts.find((p) => p.media.length > 1 && p.caption.length > 40)!;
  assert.equal(find(shared.media[0].src)!.caption, '');
});
