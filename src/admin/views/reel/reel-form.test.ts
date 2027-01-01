import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, readPlan, reelSecs, timeline, type Flight, type ReelMedia, type ReelPlan } from '../../reel.ts';
import {
  SHOTS, addShot, changeShot, cropOf, dayWords, draftText, flownPart, footLine, groupMedia, grounded, madeFrom, moveShot, pickedMedia, planKey, playable, problems, putBackShot, readDraft, readSaved, removeShot, repick, reviewChanges,
  same, settle, stillAt, suggest, swapShot, tick, ticksLine, wholeSecs,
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
  const back = putBackShot(out, 2, { shot: plan.shots[2], at: 2 });
  assert.equal(back.title, 'Changed since');
  assert.deepEqual(back.shots, plan.shots);
  assert.equal(putBackShot(out, out.shots.length, { shot: plan.shots[2], at: 2 }).shots.at(-1), plan.shots[2]);
  const full = { ...plan, shots: Array(14).fill(plan.shots[0]) };
  assert.equal(putBackShot(full, 0, { shot: plan.shots[2], at: 0 }), full);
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
  // What was waiting in the trip's file then comes back with it, and one from before that was kept is still a draft.
  const picks = { waiting: ['/photos/t/a/1.jpg'], used: true };
  assert.deepEqual(readDraft(draftText('v1', plan, picks)), { version: 'v1', plan, picks });
  assert.deepEqual(readDraft(JSON.stringify({ version: 'v1', plan, picks: 'x' })), { version: 'v1', plan });
  // Brought back once others are waiting, it hasn't used those.
  assert.equal(madeFrom(picks.waiting, picks), true);
  for (const [now, was] of [[['/photos/t/a/2.jpg'], picks], [[], picks], [picks.waiting, { ...picks, used: false }], [picks.waiting, undefined]] as const) assert.equal(madeFrom(now, was), false);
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

/* ---- flights ---- */

const PART = { x: 0, y: 0.1, w: 1, h: 0.8 };
const between = (from: string, to: string, n = 1): Flight => ({ video: `/video/flights/t/0${n}.mp4`, from, fromPart: PART, to, toPart: { ...PART, w: 0.9 } });
const DAYS = entries(Array.from({ length: 14 }, () => 5));
/** The photos of two flights that meet: the third of entry 6 to the fifth of entry 7, and on to the first of entry 8. */
const [LEFT, MET, CAME] = [DAYS[27].src, DAYS[34].src, DAYS[35].src];
const FLIGHTS = [between(LEFT, MET, 1), between(MET, CAME, 2)];

test('a trip with flights opens with them in it, each between its own two photos', () => {
  const plain = suggest(DAYS, TRIP);
  const plan = suggest(DAYS, TRIP, FLIGHTS);
  assert.deepEqual(readPlan(plan, DAYS, FLIGHTS), plan);
  assert.deepEqual(problems(plan, DAYS), []);
  const srcs = plan.shots.map((s) => s.src);
  const at = srcs.indexOf(LEFT);
  assert.deepEqual(srcs.slice(at, at + 3), [LEFT, MET, CAME]);
  assert.deepEqual(plan.shots.map((s) => s.join === 'fly'), srcs.map((s) => s === MET || s === CAME));
  assert.deepEqual([plan.shots[at + 1].flight, plan.shots[at + 2].flight], FLIGHTS);
  assert.equal(new Set(srcs).size, srcs.length);
  assert.equal(plan.shots.length, plain.shots.length, 'no more shots than without');
  assert.equal(fromOf(plan)[0], 'entry-1');
  const order = srcs.map((s) => DAYS.findIndex((m) => m.src === s));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test('a flight back in time, or of a photo that isn’t there, is not suggested, and the trip’s own photo stays', () => {
  const plain = suggest(DAYS, TRIP);
  assert.deepEqual(suggest(DAYS, TRIP, [between(CAME, LEFT), between(LEFT, '/photos/gone.jpg')]), plain);
  const hero = DAYS[37].src; // from the entry the second one comes to
  const plan = suggest(DAYS, { ...TRIP, hero }, FLIGHTS);
  assert.ok(plan.shots.some((s) => s.src === hero));
  assert.equal(plan.shots.filter((s) => s.flight).length, 2);
});

test('a flight goes when its photos are parted, moved, shown whole or swapped, and the shot melts in', () => {
  const plan = suggest(DAYS, TRIP, FLIGHTS);
  const at = plan.shots.findIndex((s) => s.src === MET);
  assert.equal(settle(plan, FLIGHTS), plan, 'nothing to put right');
  const left = (next: ReelPlan) => { const out = settle(next, FLIGHTS); assert.ok(out.shots.every((s) => (s.join === 'fly') === !!s.flight)); return out.shots.filter((s) => s.flight).length; };
  assert.equal(left(removeShot(plan, at)), 0, 'the photo both of them meet at');
  assert.equal(left(removeShot(plan, at - 1)), 1);
  assert.equal(left(moveShot(plan, at + 1, at + 2)), 1);
  assert.equal(left(changeShot(plan, at + 1, { whole: true })), 1);
  assert.equal(left(changeShot(plan, at, { whole: true })), 0);
  const out = settle(removeShot(plan, at), FLIGHTS);
  assert.equal(out.shots[at].join, 'melt');
  assert.match(grounded(plan, out), /^2 flights are out/);
  assert.match(grounded(plan, settle(removeShot(plan, at - 1), FLIGHTS)), /^A flight is out/);
  assert.equal(grounded(plan, plan), '');
  assert.equal(grounded(out, plan), '');
  // Choosing it is all it takes to have it back, and another way of coming in takes it off.
  const melted = settle(changeShot(plan, at, { join: 'melt' }), FLIGHTS);
  assert.equal('flight' in melted.shots[at], false);
  assert.deepEqual(settle(changeShot(melted, at, { join: 'fly' }), FLIGHTS), plan);
  assert.notEqual(planKey(melted), planKey(plan));
});

test('a shot put back brings back the flight to it, and the one from it', () => {
  const plan = suggest(DAYS, TRIP, FLIGHTS);
  const met = plan.shots.findIndex((s) => s.src === MET);
  for (const at of [met - 1, met, met + 1]) {
    const taken = { shot: plan.shots[at], at, next: plan.shots[at + 1] };
    const out = settle(removeShot(plan, at), FLIGHTS);
    assert.notDeepEqual(out, plan);
    assert.deepEqual(settle(putBackShot(out, at, taken), FLIGHTS), plan, `shot ${at + 1}`);
    // Another way of coming in chosen meanwhile stays, and so does a shot that is another one now.
    if (out.shots[at]?.join === 'melt' && at < met + 1) {
      const cut = changeShot(out, at, { join: 'cut' });
      assert.equal(settle(putBackShot(cut, at, taken), FLIGHTS).shots[at + 1].join, 'cut');
    }
  }
  // Both taken out, and both put back, the last of them first.
  const one = settle(removeShot(plan, met), FLIGHTS);
  const two = settle(removeShot(one, met), FLIGHTS);
  const back = settle(putBackShot(two, met, { shot: one.shots[met], at: met, next: one.shots[met + 1] }), FLIGHTS);
  assert.deepEqual(settle(putBackShot(back, met, { shot: plan.shots[met], at: met, next: plan.shots[met + 1] }), FLIGHTS), plan);
  // A shot put back between two photos chosen to fly since: the flight goes, and it is said.
  const apart = settle(changeShot(removeShot(putBackShot(plan, met, { shot: plan.shots[0], at: met }), met), met, { join: 'fly' }), FLIGHTS);
  const parted = settle(putBackShot(apart, met, { shot: plan.shots[0], at: met, next: { ...plan.shots[met], join: 'whip' } }), FLIGHTS);
  assert.match(grounded(apart, parted), /^A flight is out/);
  // Two flights from one photo: the one coming back is no reason to be silent about the one that goes.
  const [a, b, c] = DAYS.slice(0, 3).map((m) => m.src);
  const forked = [between(a, b, 1), between(a, c, 2)];
  const start = settle({ ...plan, shots: [a, b, c].map((src, i) => ({ ...plan.shots[1], src, whole: false, join: i === 1 ? 'fly' as const : 'melt' as const })) }, forked);
  const other = settle(changeShot({ ...start, shots: [start.shots[0], start.shots[2]] }, 1, { join: 'fly' }), forked);
  const both = settle(putBackShot(other, 1, { shot: start.shots[1], at: 1, next: start.shots[2] }), forked);
  assert.deepEqual([start, other, both].map((p) => p.shots.flatMap((s) => s.flight?.video ?? [])), [[forked[0].video], [forked[1].video], [forked[0].video]]);
  assert.match(grounded(other, both), /^A flight is out/);
});

test('the start of a reel keeps its length and its ends whatever the trip, and is never too short to save', () => {
  const trip = (counts: number[], pairs: [number, number][]) => {
    const media = entries(counts);
    const flights = pairs.map(([a, b], n) => between(media[a].src, media[b].src, n + 1));
    const [plain, plan] = [suggest(media, TRIP), suggest(media, TRIP, flights)];
    assert.deepEqual(problems(plan, media), [], JSON.stringify([counts, pairs]));
    assert.deepEqual(readPlan(plan, media, flights), plan);
    const at = plan.shots.map((s) => media.findIndex((m) => m.src === s.src));
    assert.deepEqual(at, [...new Set(at)].sort((a, b) => a - b), 'in order, and none twice');
    return { media, plain: plain.shots.length, shots: plan.shots.length, flown: plan.shots.filter((s) => s.flight).length, at };
  };
  for (const [counts, pairs] of [[[30], [[10, 14]]], [[15, 15], [[13, 16]]], [[10, 10, 10], [[8, 11]]], [[4, 4, 4], [[3, 5]]]] as [number[], [number, number][]][]) {
    const { plain, shots, flown } = trip(counts, pairs);
    assert.deepEqual([shots, flown], [plain, 1], JSON.stringify(counts));
  }
  const long = trip(Array.from({ length: 28 }, () => 5), [[42, 48], [48, 52]]);
  assert.deepEqual([long.shots, long.flown], [SHOTS, 2]);
  assert.equal(long.at[0], 0);
  assert.ok(long.at.at(-1)! >= 135, 'the last entry is still in it');
  // One flight inside another, or across it: only the first can have its photos side by side.
  assert.equal(trip([10, 10], [[5, 14], [7, 12]]).flown, 1);
  assert.equal(trip([10, 10], [[7, 12], [5, 14]]).flown, 1);
  assert.equal(trip([10, 10], [[5, 12], [8, 15]]).flown, 1);
  // Between the only photos there are, a flight would be all of it: they are shown as without it.
  assert.equal(trip([5], [[0, 4]]).flown, 0);
  // Nor over most of a small trip; one that costs it a shot or two is worth it.
  const most = trip([3, 3, 3, 3], [[1, 10]]);
  assert.deepEqual([most.shots, most.flown], [most.plain, 0]);
  const small = trip([2, 2, 2, 2], [[2, 5]]);
  assert.deepEqual([small.shots, small.flown], [small.plain - 2, 1]);
  // More flights than there is room for: as many as there is.
  const many = trip(Array.from({ length: 20 }, () => 2), Array.from({ length: 9 }, (_, i) => [i * 4, i * 4 + 1] as [number, number]));
  assert.equal(many.shots, many.plain);
  assert.ok(many.flown >= 4 && many.flown <= 5, String(many.flown));
});

test('the trip’s hero is in the start of a reel whatever flies over it', () => {
  const media = entries([5, 5, 5, 5, 5, 5]);
  for (const over of [between(media[11].src, media[15].src), between(media[14].src, media[15].src), between(media[13].src, media[14].src)]) {
    const plan = suggest(media, { ...TRIP, hero: media[14].src }, [over]);
    assert.ok(plan.shots.some((s) => s.src === media[14].src));
    assert.equal(plan.shots.some((s) => s.flight), over.from !== media[11].src);
  }
});

test('a saved reel is what is on the site, and is brought up to the flights there are now when it is worked on', () => {
  const plan = suggest(DAYS, TRIP, FLIGHTS);
  assert.deepEqual(readSaved(plan), plan);
  const newer = [{ ...FLIGHTS[0], video: '/video/flights/t/03.mp4' }, FLIGHTS[1]];
  for (const now of [newer, FLIGHTS.slice(1), []]) {
    const opened = settle(readSaved(plan)!, now);
    assert.equal(same(opened, plan), false, 'so it can be saved');
    assert.deepEqual(reviewChanges(plan, opened).map((c) => c.plain), [now.length ? '1 changed' : '2 changed']);
  }
  const bad = { ...plan, shots: plan.shots.map((s) => (s.flight ? { ...s, flight: { video: 1 } } : s)) };
  assert.ok(readSaved(bad)!.shots.every((s) => s.join !== 'fly'));
});

test('a draft whose flight is there no more melts there instead, and opens', () => {
  const plan = suggest(DAYS, TRIP, FLIGHTS);
  const at = plan.shots.findIndex((s) => s.src === MET);
  assert.deepEqual(readDraft(draftText('v', plan), FLIGHTS)!.plan, plan);
  const opened = readDraft(draftText('v', plan))!.plan;
  assert.deepEqual(opened.shots.map((s) => s.join).slice(at, at + 2), ['melt', 'melt']);
  assert.ok(opened.shots.every((s) => !('flight' in s)));
  // With its photo gone it is played without that shot, and so without what flew to it and from it.
  const out = playable(plan, DAYS.filter((m) => m.src !== MET)).plan;
  assert.equal(out.shots.length, plan.shots.length - 1);
  assert.ok(out.shots.every((s) => s.join !== 'fly'));
});

test('a photo beside a flight is framed within what the flight shows of it', () => {
  const plan = suggest(DAYS, TRIP, FLIGHTS);
  const at = plan.shots.findIndex((s) => s.src === MET);
  assert.deepEqual([at - 2, at - 1, at, at + 1].map((i) => flownPart(plan, i)), [null, PART, { ...PART, w: 0.9 }, { ...PART, w: 0.9 }]);
  for (const shape of ['tall', 'wide'] as const) for (const x of [0, 0.5, 1]) {
    const seen = cropOf(1.5, shape, [x, 0], PART);
    assert.ok(seen.x >= -1e-9 && seen.y >= PART.y - 1e-9 && seen.x + seen.w <= 1 + 1e-9 && seen.y + seen.h <= 0.9 + 1e-9, JSON.stringify(seen));
    const screen = shape === 'tall' ? 816 / 1088 : 1280 / 720;
    assert.ok(Math.abs((seen.w * 1.5) / seen.h - screen) < 1e-6);
  }
});

/* ---- the pictures picked for it ---- */

test('a reel of picked pictures has every one of them and no others, however many', () => {
  const media = entries(Array.from({ length: 28 }, () => 7));
  for (const n of [3, 4, 10, 14]) {
    const mine = Array.from({ length: n }, (_, i) => media[i * 13 + 2].src);
    const plan = suggest(media, { ...TRIP, hero: media[0].src }, [], [...mine].reverse());
    assert.deepEqual(readPlan(plan, media), plan);
    assert.deepEqual(problems(plan, media), []);
    assert.deepEqual(plan.shots.map((s) => s.src), mine, 'in the order of the trip, whatever order they were ticked in');
  }
});

test('with fewer picked than a reel takes, or ones that have gone, it is suggested as it always was', () => {
  const media = entries([4, 4, 4, 4]);
  const asEver = suggest(media, TRIP);
  assert.ok(same(suggest(media, TRIP, [], []), asEver));
  assert.ok(same(suggest(media, TRIP, [], [media[3].src, media[9].src]), asEver));
  assert.ok(same(suggest(media, TRIP, [], [media[3].src, media[9].src, '/photos/t/gone.jpg']), asEver));
  assert.deepEqual(pickedMedia(media, [media[3].src, media[9].src]), []);
});

test('a picked video opens the reel, and one that wasn’t picked doesn’t', () => {
  const media = entries([3, 3, 3]);
  media[4] = { ...media[4], video: '/video/t/entry-2/02-a.mp4' };
  media[7] = { ...media[7], video: '/video/t/entry-3/02-a.mp4' };
  assert.deepEqual(suggest(media, TRIP, [], [0, 2, 7].map((i) => media[i].src)).shots.map((s) => s.src), [7, 0, 2].map((i) => media[i].src));
});

test('a picked reel flies where it can, and never drops a picked photo to do it', () => {
  const media = entries([5]);
  const whole = { x: 0, y: 0, w: 1, h: 1 };
  const flights: Flight[] = [{ video: '/video/flights/t/01.mp4', from: media[0].src, fromPart: whole, to: media[2].src, toPart: whole }];
  const between = suggest(media, TRIP, flights, media.slice(0, 4).map((m) => m.src));
  assert.deepEqual(between.shots.map((s) => s.src), media.slice(0, 4).map((m) => m.src));
  assert.ok(between.shots.every((s) => s.join !== 'fly'));
  const beside = suggest(media, TRIP, flights, [0, 2, 3].map((i) => media[i].src));
  assert.deepEqual(beside.shots.map((s) => s.join === 'fly'), [false, true, false]);
});

test('picking again keeps what was done to the shots that stay, and puts the new ones where the trip has them', () => {
  const media = entries([4, 4, 4]);
  const at = (...i: number[]) => i.map((n) => media[n].src);
  const was = changeShot(suggest(media, TRIP, [], at(0, 5, 6, 11)), 1, { words: 'Our words', focus: [0.1, 0.9], secs: 4 });
  const now = repick(was, media, at(0, 2, 5, 11));
  assert.deepEqual(now.shots.map((s) => s.src), at(0, 2, 5, 11));
  assert.deepEqual(now.shots[2], was.shots[1]);
  assert.deepEqual(now.shots[0], was.shots[0]);
  assert.deepEqual(problems(now, media), []);
  now.shots.forEach((s, i) => { if (i) assert.notEqual(s.join, now.shots[i - 1].join); });
  // The same ones, or too few: nothing is touched.
  assert.equal(repick(was, media, at(11, 6, 5, 0)), was);
  assert.equal(repick(was, media, at(0, 5)), was);
  // None of the old ones: a new start, under the same title and filter.
  const fresh = repick({ ...was, title: 'Mine', look: 'camcorder' }, media, at(1, 2, 3));
  assert.deepEqual([fresh.title, fresh.look, ...fresh.shots.map((s) => s.src)], ['Mine', 'camcorder', ...at(1, 2, 3)]);
});

test('a reel put in an order of its own keeps it when a picture is added, and its opening video stays first', () => {
  const media = entries([4, 4, 4]);
  media[8] = { ...media[8], video: '/video/t/entry-3/01-a.mp4' };
  const at = (...i: number[]) => i.map((n) => media[n].src);
  const was = suggest(media, TRIP, [], at(1, 5, 8, 9));
  assert.deepEqual(was.shots.map((s) => s.src), at(8, 1, 5, 9));
  assert.deepEqual(repick(was, media, at(0, 1, 5, 8, 9)).shots.map((s) => s.src), at(8, 0, 1, 5, 9));
  const turned = moveShot(was, 3, 1);
  assert.deepEqual(repick(turned, media, at(1, 5, 8, 9, 11)).shots.map((s) => s.src).filter((s) => s !== media[11].src), turned.shots.map((s) => s.src));
});

test('a photo that is in a reel twice gives way when there is no room for it, and not before', () => {
  const media = entries([10, 10]);
  const at = (n: number) => media.slice(0, n).map((m) => m.src);
  const three = suggest(media, TRIP, [], at(3));
  const twice = { ...three, shots: [...three.shots, { ...three.shots[0], join: 'cut' as const }] };
  assert.equal(repick(twice, media, at(5)).shots.length, 6);
  const full = repick(twice, media, at(LIMITS.shots.max));
  assert.deepEqual([full.shots.length, new Set(full.shots.map((s) => s.src)).size], [LIMITS.shots.max, LIMITS.shots.max]);
});

test('a tap ticks and unticks, in the trip’s order, and stops at the most a reel takes', () => {
  const media = entries([10, 10]);
  const src = media.map((m) => m.src);
  assert.deepEqual(tick([src[5]], src[2], media), [src[2], src[5]]);
  assert.deepEqual(tick([src[2], src[5]], src[2], media), [src[5]]);
  const full = src.slice(0, LIMITS.shots.max);
  assert.deepEqual(tick(full, src[19], media), full);
  assert.equal(tick(full, src[0], media).length, LIMITS.shots.max - 1);
  assert.match(ticksLine(0), /Choose 3 to 14/);
  assert.match(ticksLine(2), /at least 3/);
  assert.match(ticksLine(5), /room for 9 more/);
  assert.match(ticksLine(14), /the most/);
});
