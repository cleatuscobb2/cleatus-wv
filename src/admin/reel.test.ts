/** Run with: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FLY_SECS, FLY_SHARED, JOIN_SECS, LIMITS, LOOP_SECS, flightInto, frameAt, latestStart, readPlan, reelSecs, timeline, type Flight, type ReelPlan, type Shot } from './reel.ts';

const shot = (n: number, more: Partial<Shot> = {}): Shot =>
  ({ src: `/photos/t/e/0${n}-a.jpg`, secs: 1, focus: [0.5, 0.5], whole: false, words: `Place ${n}`, small: `${n} Dec`, join: 'whip', ...more });
const plan = (more: Partial<ReelPlan> = {}): ReelPlan => ({ title: 'A trip', look: 'as-shot', shots: [shot(1), shot(2), shot(3, { join: 'cut' }), shot(4)], ...more });
const media = [1, 2, 3, 4].map((n) => ({ src: `/photos/t/e/0${n}-a.jpg` }));
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);

test('each shot has its own time, joins are extra, and a cut takes none', () => {
  const line = timeline(plan());
  near(line[0].start, 0); near(line[0].end, 1); near(line[0].gone, 1 + JOIN_SECS);
  near(line[1].seen, 1); near(line[1].start, 1 + JOIN_SECS); near(line[1].gone, line[1].end);
  near(line[2].seen, line[2].start);
  near(reelSecs(plan()), 4 + 2 * JOIN_SECS + LOOP_SECS);
});

test('a frame is one shot, or two during a join, and there is always one', () => {
  const p = plan();
  assert.deepEqual([frameAt(p, 0.5).a.shot, frameAt(p, 0.5).b, frameAt(p, 0.5).join], [0, null, null]);
  const joining = frameAt(p, 1 + JOIN_SECS / 2);
  assert.deepEqual([joining.a.shot, joining.b?.shot, joining.join], [0, 1, 'whip']);
  near(joining.mix, 0.5);
  const total = reelSecs(p);
  let last = 0;
  for (let t = 0; t < total; t += 1 / 30) {
    const f = frameAt(p, t);
    assert.ok(f.a.shot >= last && f.a.along >= 0 && f.a.along <= 1 && f.mix >= 0 && f.mix <= 1);
    assert.equal(f.b !== null, f.join !== null);
    last = f.a.shot;
  }
  assert.equal(last, 3);
});

test('a shot moves on without a jump from its join into its own time', () => {
  const p = plan();
  const { start } = timeline(p)[1];
  near(frameAt(p, start - 1e-7).b!.secs, frameAt(p, start + 1e-7).a.secs);
  assert.ok(Math.abs(frameAt(p, start - 1e-7).b!.along - frameAt(p, start + 1e-7).a.along) < 1e-5);
});

test('the reel comes round to exactly where it starts', () => {
  const p = plan();
  const end = frameAt(p, reelSecs(p) - 1e-9);
  assert.deepEqual([end.join, end.b?.shot, end.b?.secs], ['loop', 0, 0]);
  assert.ok(end.mix > 0.999);
  assert.deepEqual(frameAt(p, reelSecs(p)), frameAt(p, 0));
  assert.deepEqual(frameAt(p, reelSecs(p) + 0.5).a.shot, 0);
});

test('the title is over the first shot and the last, and places are over the rest', () => {
  const p = plan();
  const line = timeline(p);
  const mid = (i: number) => frameAt(p, (line[i].start + line[i].end) / 2).words!;
  assert.deepEqual([mid(0).text, mid(0).big, mid(3).text, mid(3).big], ['A trip', true, 'A trip', true]);
  assert.deepEqual([mid(1).text, mid(1).small, mid(1).big, mid(1).alpha], ['Place 2', '2 Dec', false, 1]);
  assert.equal(frameAt(p, 1 + JOIN_SECS / 2).words, null);
  assert.equal(frameAt(plan({ title: '' }), 0.5).words?.text, 'Place 1');
  assert.equal(frameAt(plan({ title: '', shots: [shot(1, { words: '', small: '' }), shot(2), shot(3)] }), 0.5).words, null);
});

test('a plan is read with only what belongs in it', () => {
  const raw = { ...plan(), extra: 1, shots: plan().shots.map((s) => ({ ...s, lat: 1, words: '  Sa   Pa ', secs: 1.23456 })) };
  const read = readPlan(raw, media);
  assert.deepEqual(Object.keys(read), ['title', 'look', 'shots']);
  assert.deepEqual(read.shots[0], { ...shot(1), words: 'Sa Pa', secs: 1.23 });
  const moving = readPlan({ ...plan(), shots: [shot(1, { video: '/video/t/e/01-a.mp4', from: 39.2 }), shot(2), shot(3)] }, [{ src: media[0].src, video: '/video/t/e/01-a.mp4' }, ...media.slice(1)]);
  assert.deepEqual([moving.shots[0].video, moving.shots[0].from], ['/video/t/e/01-a.mp4', 39.2]);
});

test('a plan that can’t be made is refused, in words', () => {
  const no = (more: object, why: RegExp) => assert.throws(() => readPlan({ ...plan(), ...more }, media), why);
  no({ shots: [shot(1), shot(2)] }, /at least 3/);
  no({ shots: Array.from({ length: LIMITS.shots.max + 1 }, () => shot(1)) }, /at most 14/);
  no({ look: 'sepia' }, /filter/);
  no({ title: 'x'.repeat(61) }, /title is too long/);
  const bad = (more: object, why: RegExp) => no({ shots: [shot(1, more as Partial<Shot>), shot(2), shot(3)] }, why);
  bad({ src: '/photos/other/e/01-a.jpg' }, /Shot 1 isn’t one of this trip/);
  bad({ video: '/video/other.mp4' }, /isn’t one of this trip/);
  bad({ secs: 0.1 }, /has to last/);
  bad({ secs: NaN }, /has to last/);
  bad({ focus: [2, 0] }, /point/);
  bad({ focus: [0.5] }, /point/);
  bad({ join: 'explode' }, /comes in/);
  bad({ look: 'sepia' }, /filter/);
  bad({ words: 'a <b>' }, /character/);
  no({ shots: Array.from({ length: 9 }, () => shot(1, { secs: 5 })) }, /seconds long/);
  assert.throws(() => readPlan(null, media));
});

const ALL = { x: 0, y: 0, w: 1, h: 1 };
const flight = (from: number, to: number): Flight => ({ video: `/video/flights/t/0${from}.mp4`, from: media[from - 1].src, fromPart: ALL, to: media[to - 1].src, toPart: { ...ALL, w: 0.9 } });
const flown = () => plan({ shots: [shot(1), shot(2, { join: 'fly', flight: flight(1, 2) }), shot(3, { join: 'cut' }), shot(4)] });

test('a flight takes its own time between two shots, and each photo is seen for the start and the end of it', () => {
  const p = flown();
  const line = timeline(p);
  near(line[0].end, 1); near(line[0].gone, 1 + FLY_SHARED);
  near(line[1].seen, 1 + FLY_SECS - FLY_SHARED); near(line[1].start, 1 + FLY_SECS); near(line[1].end, 2 + FLY_SECS);
  near(reelSecs(p), 4 + FLY_SECS + JOIN_SECS + LOOP_SECS);
  let last = 0;
  for (let t = 0.02; t < reelSecs(p); t += 1 / 30) {
    const f = frameAt(p, t);
    assert.equal(f.join === 'fly', t > 1 && t < 1 + FLY_SECS, `at ${t}`);
    if (f.join === 'fly') { assert.deepEqual([f.a.shot, f.b!.shot], [0, 1]); near(f.mix, (t - 1) / FLY_SECS); }
    for (const m of [f.a, f.b]) if (m) assert.ok(m.along >= 0 && m.along <= 1 && m.secs >= 0, JSON.stringify(f));
    assert.ok(f.a.shot >= last);
    last = f.a.shot;
  }
  // Nothing jumps where the flight hands over to the photo it came to.
  near(frameAt(p, line[1].start - 1e-7).b!.secs, frameAt(p, line[1].start + 1e-7).a.secs);
  assert.equal(frameAt(p, 1 + FLY_SECS / 2).words, null);
});

test('a flight is only from its own first photo to its second, with neither a video or shown whole', () => {
  const [one, two] = [shot(1), shot(2)];
  const all = [flight(1, 2)];
  assert.equal(flightInto(one, two, all), all[0]);
  assert.equal(flightInto(two, one, all), undefined);
  assert.equal(flightInto(undefined, two, all), undefined);
  assert.equal(flightInto(one, shot(3), all), undefined);
  for (const more of [{ whole: true }, { video: '/video/t/e/01-a.mp4', from: 0 }]) {
    assert.equal(flightInto({ ...one, ...more }, two, all), undefined);
    assert.equal(flightInto(one, { ...two, ...more }, all), undefined);
  }
});

test('which flight a shot comes in with is looked up, whatever is sent', () => {
  const sent = flown();
  sent.shots[1].flight = { ...flight(1, 2), video: '/video/somewhere/else.mp4', extra: 1 } as Flight;
  assert.deepEqual(readPlan(sent, media, [flight(1, 2)]), flown());
  assert.throws(() => readPlan(sent, media), /Shot 2 has no flight to it/);
  assert.throws(() => readPlan(sent, media, [flight(2, 3)]), /Shot 2 has no flight to it/);
  assert.equal('flight' in readPlan({ ...sent, shots: sent.shots.map((s) => ({ ...s, join: 'melt' })) }, media, [flight(1, 2)]).shots[1], false);
  assert.throws(() => readPlan(plan({ shots: [shot(1, { join: 'fly' }), shot(2), shot(3)] }), media, [flight(1, 2)]), /Shot 1 has no flight/);
});

test('a video starts no later than lets it run for as long as its shot is seen', () => {
  assert.equal(latestStart(32.1, 2), 30.1);
  assert.equal(latestStart(32.1, 6), 26.1);
  assert.equal(latestStart(4.04, 2.5), 1.5);
  assert.equal(latestStart(2, 6), 0, 'one shorter than its shot starts at its beginning');
});
