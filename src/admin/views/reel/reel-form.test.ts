import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, readPlan, reelSecs, timeline, type ReelMedia, type ReelPlan } from '../../reel.ts';
import {
  SHOTS, addShot, cropOf, dayWords, draftText, footLine, groupMedia, moveShot, playable, problems, putBackShot, readDraft, readSaved, removeShot, reviewChanges,
  same, stillAt, suggest, swapShot, wholeSecs,
} from './reel-form.ts';

const TRIP = { title: 'Vietnam! Here we ngo!', hero: null };
/** `counts[i]` photos in the i-th entry, one entry a day from 1 December. */
const entries = (counts: number[], over: Partial<ReelMedia> = {}): ReelMedia[] => counts.flatMap((n, e) => Array.from({ length: n }, (_, i) => ({
  src: `/photos/t/entry-${e + 1}/${String(i + 1).padStart(2, '0')}-a.jpg`, from: `entry-${e + 1}`, title: `Entry ${e + 1}`,
  day: `2026-12-${String((e % 28) + 1).padStart(2, '0')}`, place: `Place ${e + 1}`, ...over,
})));
const fromOf = (plan: ReelPlan) => plan.shots.map((s) => s.src.split('/')[3]);

/** What every suggestion has to be, whatever the trip. */
function sound(plan: ReelPlan, media: ReelMedia[]) {
  assert.deepEqual(readPlan(plan, media), plan);
  assert.deepEqual(problems(plan, media), []);
  assert.ok(plan.shots.length <= SHOTS);
  assert.equal(new Set(plan.shots.map((s) => s.src)).size, plan.shots.length, 'no photo twice');
  plan.shots.forEach((s, i) => { if (i) assert.notEqual(s.join, plan.shots[i - 1].join, `shot ${i + 1} comes in as the one before did`); });
}

test('a trip with 3 photos makes a reel of 3, long enough to look at', () => {
  const media = entries([3]);
  const plan = suggest(media, TRIP);
  sound(plan, media);
  assert.deepEqual(plan.shots.map((s) => s.src), media.map((m) => m.src));
  assert.ok(reelSecs(plan) > 8);
});

test('a trip with 10 photos uses them all, in order, in about 20 seconds', () => {
  const media = entries([2, 3, 1, 4]);
  const plan = suggest(media, TRIP);
  sound(plan, media);
  assert.deepEqual(plan.shots.map((s) => s.src), media.map((m) => m.src));
  assert.ok(Math.abs(reelSecs(plan) - 20) < 2, String(reelSecs(plan)));
  assert.equal(plan.title, TRIP.title);
  assert.deepEqual([plan.shots[2].words, plan.shots[2].small], ['Place 2', '2 Dec 2026']);
});

test('a trip with 200 photos in 28 entries gets one from ten of them, first to last', () => {
  const media = entries(Array.from({ length: 28 }, (_, i) => (i % 2 ? 6 : 8)));
  assert.ok(media.length > 190);
  const plan = suggest(media, TRIP);
  sound(plan, media);
  assert.equal(plan.shots.length, SHOTS);
  const from = fromOf(plan);
  assert.equal(new Set(from).size, SHOTS);
  assert.deepEqual([from[0], from.at(-1)], ['entry-1', 'entry-28']);
  const gaps = from.slice(1).map((f, i) => Number(f.slice(6)) - Number(from[i].slice(6)));
  assert.ok(Math.max(...gaps) - Math.min(...gaps) <= 1, `evenly spread: ${gaps}`);
});

test('one entry only: ten of its photos, spread from its first to its last', () => {
  const media = entries([40]);
  const plan = suggest(media, TRIP);
  sound(plan, media);
  assert.equal(plan.shots.length, SHOTS);
  assert.deepEqual([plan.shots[0].src, plan.shots.at(-1)!.src], [media[0].src, media[39].src]);
});

test('no places and no days: the words are left empty, not made up', () => {
  const media = entries([4, 4], { place: '', day: '' });
  const plan = suggest(media, TRIP);
  sound(plan, media);
  assert.ok(plan.shots.every((s) => s.words === '' && s.small === ''));
});

test('a video in the middle of the trip opens the reel, and the rest keeps its order', () => {
  const media = entries([2, 2, 2, 2]);
  media.splice(5, 0, { ...media[4], src: '/photos/t/entry-3/09-boat.jpg', video: '/video/t/entry-3/09-boat.mp4' });
  const plan = suggest(media, TRIP);
  sound(plan, media);
  assert.deepEqual([plan.shots[0].video, plan.shots[0].from], ['/video/t/entry-3/09-boat.mp4', 0]);
  assert.deepEqual(plan.shots.slice(1).map((s) => s.src), media.filter((m) => !m.video).map((m) => m.src));
});

test('an entry gives the photo chosen as the trip’s hero, when it holds it', () => {
  const media = entries(Array(12).fill(5));
  const plan = suggest(media, { ...TRIP, hero: media[3].src });
  sound(plan, media);
  assert.equal(plan.shots[0].src, media[3].src);
});

test('the trip’s pictures and Instagram fill a reel only when the entries can’t, each on its own day', () => {
  const extra: ReelMedia[] = [
    { src: '/photos/pictures/boat/01-a.jpg', from: 'pictures', title: 'Boat', day: '2026-12-02', place: '' },
    { src: '/photos/instagram/1/1.jpg', from: 'instagram', title: 'Instagram', day: '2026-12-01', place: '' },
  ];
  const few = [...entries([1, 1, 1]), ...extra];
  const plan = suggest(few, TRIP);
  sound(plan, few);
  assert.deepEqual(plan.shots.map((s) => s.src), [few[0], extra[1], few[1], extra[0], few[2]].map((m) => m.src));
  const many = [...entries(Array(10).fill(2)), ...extra];
  assert.ok(suggest(many, TRIP).shots.every((s) => s.src.startsWith('/photos/t/')));
});

test('a long title, a long place and a stray mark are brought to what a reel takes', () => {
  const media = entries([4], { place: 'Rio Lagartos Biosphere Reserve, Yucatan <Mexico>' });
  const plan = suggest(media, { title: 'Iceland, Germany, Austria, Croatia, Bosnia and then all of the way home again', hero: null });
  sound(plan, media);
  assert.equal(plan.title, 'Iceland, Germany, Austria, Croatia');
  assert.equal(suggest(media, { title: 'The one where we went all the way round the world and back again', hero: null }).title, 'The one where we went all the way round the world and back');
  assert.equal(plan.shots[0].words, 'Rio Lagartos Biosphere Reserve');
});

test('the same photo in two entries is suggested once', () => {
  const media = [...entries([2, 2]), { ...entries([1])[0], from: 'entry-9', title: 'Entry 9', day: '2026-12-09' }];
  sound(suggest(media, TRIP), media);
});

test('photos are listed by the entry they are in, then each picture, then Instagram', () => {
  const media = [...entries([2, 1]), { src: '/p1', from: 'pictures', title: 'Boat', day: '2026-12-02', place: '' },
    { src: '/p2', from: 'pictures', title: 'Train', day: '2026-12-03', place: '' }, { src: '/i1', from: 'instagram', title: 'Instagram', day: '2026-12-01', place: '' },
    { src: '/i2', from: 'instagram', title: 'Instagram', day: '2026-12-04', place: '' }];
  assert.deepEqual(groupMedia(media).map((g) => [g.title, g.day, g.items.length]), [
    ['Entry 1', '2026-12-01', 2], ['Entry 2', '2026-12-02', 1], ['Boat', '2026-12-02', 1], ['Train', '2026-12-03', 1], ['Instagram', '', 2],
  ]);
});

const MEDIA = entries([3, 3, 3]);
const plan = suggest(MEDIA, TRIP);

test('a shot moves one along, and not off either end', () => {
  const was = plan.shots.map((s) => s.src);
  assert.deepEqual(moveShot(plan, 1, 2).shots.map((s) => s.src).slice(0, 4), [was[0], was[2], was[1], was[3]]);
  assert.equal(moveShot(plan, 0, -1), plan);
  assert.equal(moveShot(plan, 8, 9), plan);
});

test('another photo brings its own place and date, but never over words somebody wrote', () => {
  const to = MEDIA[8];
  const moved = { ...plan, shots: plan.shots.map((s, i) => (i === 1 ? { ...s, focus: [0.2, 0.9] as [number, number], whole: true, secs: 2.2, join: 'cut' as const } : s)) };
  const swapped = swapShot(moved, 1, to, MEDIA).shots[1];
  assert.deepEqual([swapped.src, swapped.words, swapped.small], [to.src, 'Place 3', '3 Dec 2026']);
  assert.deepEqual([swapped.focus, swapped.whole], [[0.5, 0.42], false], 'the point to keep in view was the old photo’s');
  assert.deepEqual([swapped.secs, swapped.join], [2.2, 'cut'], 'how long and how it comes in are the shot’s own');
  const written = { ...plan, shots: plan.shots.map((s, i) => (i === 1 ? { ...s, words: 'Bún chả' } : s)) };
  const kept = swapShot(written, 1, to, MEDIA).shots[1];
  assert.deepEqual([kept.words, kept.small], ['Bún chả', '3 Dec 2026']);
  const film = { ...to, video: '/video/x.mp4' };
  assert.deepEqual([swapShot(plan, 1, film, MEDIA).shots[1].video, swapShot(plan, 1, film, MEDIA).shots[1].from], ['/video/x.mp4', 0]);
  const back = swapShot(swapShot(plan, 1, film, MEDIA), 1, MEDIA[1], MEDIA).shots[1];
  assert.ok(!('video' in back) && !('from' in back));
});

test('a shot is added at the end and taken out, within what a reel can hold', () => {
  const more = addShot(plan, MEDIA[0]);
  assert.equal(more.shots.length, plan.shots.length + 1);
  assert.notEqual(more.shots.at(-1)!.join, more.shots.at(-2)!.join);
  let full = plan;
  for (let i = 0; i < 20; i++) full = addShot(full, MEDIA[0]);
  assert.equal(full.shots.length, LIMITS.shots.max);
  assert.deepEqual(removeShot(plan, 0).shots.map((s) => s.src), plan.shots.slice(1).map((s) => s.src));
  const three = { ...plan, shots: plan.shots.slice(0, 3) };
  assert.equal(removeShot(three, 0), three);
});

test('a shot taken out goes back into the reel as it is by now, and only where there is room', () => {
  const plan = suggest(MEDIA, TRIP);
  const out = { ...removeShot(plan, 2), title: 'Changed since' };
  const back = putBackShot(out, 2, plan.shots[2]);
  assert.equal(back.title, 'Changed since');
  assert.deepEqual(back.shots, plan.shots);
  assert.equal(putBackShot(out, out.shots.length, plan.shots[2]).shots.at(-1), plan.shots[2]);
  const full = { ...plan, shots: Array(14).fill(plan.shots[0]) };
  assert.equal(putBackShot(full, 0, plan.shots[2]), full);
});

test('choosing the photo a shot already has changes nothing about it', () => {
  const plan = suggest(MEDIA, TRIP);
  const set = { ...plan, shots: plan.shots.map((s, i) => (i === 1 ? { ...s, focus: [0.1, 0.9] as [number, number], whole: true } : s)) };
  const { src, video } = set.shots[1];
  assert.equal(swapShot(set, 1, MEDIA.find((m) => m.src === src && m.video === video)!, MEDIA), set);
});

test('what stands in the way is said about the thing it is about', () => {
  const at = (part: Partial<ReelPlan['shots'][0]>, i = 2) => ({ ...plan, shots: plan.shots.map((s, j) => (j === i ? { ...s, ...part } : s)) });
  assert.deepEqual(problems(at({ src: '/photos/gone.jpg' }), MEDIA).map((p) => [p.at, p.part]), [[2, 'photo']]);
  assert.deepEqual(problems(at({ words: 'a < b' }), MEDIA).map((p) => [p.at, p.part]), [[2, 'words']]);
  assert.deepEqual(problems(at({ small: 'x'.repeat(30) }), MEDIA).map((p) => [p.at, p.part]), [[2, 'small']]);
  assert.deepEqual(problems({ ...plan, title: '<b>' }, MEDIA).map((p) => p.at), ['title']);
  const long = { ...plan, shots: plan.shots.map((s) => ({ ...s, secs: 6 })) };
  assert.deepEqual(problems(long, MEDIA).map((p) => p.at), ['reel']);
  assert.match(problems(long, MEDIA)[0].text, /58 seconds/);
  // Whatever the server's own check would refuse is never let through in silence.
  assert.equal(problems(at({ secs: 0.1 }), MEDIA).length, 1);
  assert.equal(problems({ ...plan, shots: plan.shots.slice(0, 2) }, MEDIA).length, 1);
});

test('the foot says where things stand', () => {
  const say = (o: Partial<Parameters<typeof footLine>[0]>) => footLine({ problems: [], isNew: false, changed: false, hosted: true, ...o });
  assert.equal(say({}), 'No unsaved changes');
  assert.equal(say({ changed: true }), 'Unsaved changes');
  assert.equal(say({ isNew: true }), 'Not on the site yet');
  assert.equal(say({ changed: true, problems: [{ at: 2, text: 'x' }] }), 'Shot 3 has something to fix first');
  assert.equal(say({ changed: true, problems: [{ at: 2, text: 'x' }, { at: 'title', text: 'y' }] }), '2 things to fix first');
});

test('the review lists what changed since the reel on the site', () => {
  assert.deepEqual(reviewChanges(plan, plan), []);
  const now = moveShot({ ...plan, title: 'Hanoi', look: 'melt' as never }, 0, 1);
  assert.deepEqual(reviewChanges(plan, { ...now, look: 'neon-night' }).map((c) => [c.label, c.was, c.now ?? c.plain]), [
    ['Title', TRIP.title, 'Hanoi'], ['Filter', 'Warm film', 'Neon night'], ['Shots', undefined, 'in a different order'],
  ]);
  const edited = removeShot(swapShot({ ...plan, shots: plan.shots.map((s, i) => (i === 4 ? { ...s, secs: 3 } : s)) }, 1, { ...MEDIA[0], src: '/photos/new.jpg' }, MEDIA), 0);
  assert.deepEqual(reviewChanges(plan, edited).map((c) => c.plain), ['1 added', '2 taken out', '1 changed']);
});

test('spaces at the ends are no change, since the site takes them off', () => {
  assert.ok(same(plan, { ...plan, title: ` ${plan.title}  ` }));
  assert.ok(!same(plan, { ...plan, title: 'x' }));
});

test('a saved reel is opened by its shape, even with a photo that has gone; anything else is not a reel', () => {
  assert.deepEqual(readSaved({ ...plan, tall: { src: 'x' }, wide: {} }), plan);
  for (const bad of [null, 'x', {}, { shots: [] }, { ...plan, look: 'sepia' }, { ...plan, shots: [1, 2, 3] }]) assert.equal(readSaved(bad), null);
});

test('a draft comes back as it was left, half-typed or too long and all, and a broken one is dropped', () => {
  const half = { ...plan, title: ' a <', shots: plan.shots.map((s) => ({ ...s, secs: 6 })) };
  assert.deepEqual(readDraft(draftText('v1', half)), { version: 'v1', plan: half });
  assert.deepEqual(readDraft(draftText(null, plan)), { version: null, plan });
  for (const bad of [null, '', '{', '{}', '{"version":1,"plan":{}}', JSON.stringify({ version: 'v', plan: { ...plan, shots: [{ src: 1 }] } })]) assert.equal(readDraft(bad), null);
});

test('a photo that has gone is left out of what is played, and the rest keep their numbers', () => {
  const gone = { ...plan, shots: plan.shots.map((s, i) => (i === 1 ? { ...s, src: '/photos/gone.jpg' } : s)) };
  const out = playable(gone, MEDIA);
  assert.equal(out.plan.shots.length, plan.shots.length - 1);
  assert.deepEqual(out.shots.slice(0, 3), [0, 2, 3]);
  assert.equal(playable(plan, MEDIA).plan, plan);
});

test('a shot is shown still at its own middle, where its words are out', () => {
  const { start, end } = timeline(plan)[3];
  assert.equal(stillAt(plan, 3), (start + end) / 2);
});

test('the frame drawn on a photo is what each screen shows of it', () => {
  // A 3:2 photo on a phone: full height, a slice of its width, held inside the photo.
  const tall = cropOf(1.5, 'tall', [0, 0.5]);
  assert.deepEqual([tall.x, tall.y, tall.h], [0, 0, 1]);
  assert.ok(Math.abs(tall.w - 0.5) < 1e-9);
  assert.equal(cropOf(1.5, 'tall', [1, 0.5]).x, 1 - tall.w);
  const wide = cropOf(0.75, 'wide', [0.5, 0.5]);
  assert.equal(wide.w, 1);
  assert.ok(Math.abs(wide.y - (1 - wide.h) / 2) < 1e-9);
});

test('days are written the same by every browser', () => {
  assert.equal(dayWords('2018-09-05'), '5 Sep 2018');
  assert.equal(dayWords(''), '');
  assert.equal(dayWords('soon'), '');
});

test('the length said is the nearest second, and never the most there can be for a reel that is over it', () => {
  const plan = suggest(entries([4, 4, 4]), TRIP);
  const ends = { ...plan, shots: plan.shots.map((s) => ({ ...s, secs: 6 })) };
  assert.equal(wholeSecs(plan), Math.round(reelSecs(plan)));
  assert.ok(reelSecs(ends) > LIMITS.total);
  assert.equal(wholeSecs(ends), Math.ceil(reelSecs(ends)));
  assert.match(problems(ends, entries([4, 4, 4])).find((p) => p.at === 'reel')!.text, new RegExp(`${wholeSecs(ends)} seconds`));
});
