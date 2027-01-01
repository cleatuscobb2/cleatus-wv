import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFLICT, LABEL, NO_HERO, changes, collapse, current, dayLine, daysBetween, photoKey, pickedHero, reelLine, rewritten, savedNote, show,
  startBoxes, startPick, toSend, unsavedLine,
} from './trip-form.ts';
import type { Boxes, PhotoGroup, State } from './trip-form.ts';
import { daysBetween as serverDays, validateTripEdit } from '../trip-edit.ts';

const names = { VN: 'Vietnam', LA: 'Laos', JP: 'Japan' };
const entries = [
  { slug: 'day-1-hanoi', title: 'Hanoi, at last' },
  { slug: 'day-2-sa-pa', title: 'Up to Sa Pa' },
];
const saved: State = {
  title: 'Vietnam! Here we ngo!', shortTitle: 'Vietnam', dateStart: '2026-12-23', dateEnd: '2027-01-06',
  countries: ['VN', 'JP'], regions: ['Ha Noi', 'Sa Pa'], summary: 'North first, then we see.', summaryNeedsReview: false,
  hero: '/photos/vietnam/day-1/lake.jpg', startHere: 'day-1-hanoi', reelPhotos: [],
};
const groups: PhotoGroup[] = [
  { slug: 'day-1-hanoi', title: 'Hanoi, at last', date: '2026-12-23', photos: [
    { src: '/photos/vietnam/day-1/lake.jpg', show: true },
    { src: '/photos/vietnam/day-1/train.heic', show: false },
  ] },
  { slug: 'day-2-sa-pa', title: 'Up to Sa Pa', date: '2026-12-24', photos: [
    { src: '/photos/vietnam/day-2/terraces.jpg', show: true },
    { src: '/photos/vietnam/day-1/lake.jpg', show: true },
  ] },
];
/** The boxes exactly as the page first draws them for `saved`. */
const untouched = (): Boxes => ({ ...startBoxes(saved, entries), hero: pickedHero(startPick(saved.hero, groups), groups) });

test('an untouched form adds up to what is saved', () => {
  assert.deepEqual(current(untouched(), saved), saved);
  assert.deepEqual(changes(saved, current(untouched(), saved), names, entries), []);
});

test('the boxes are tidied the way the trip is kept', () => {
  const cur = current({
    ...untouched(),
    title: '  Vietnam, slowly ', shortTitle: ' VN ',
    summary: '  Two lines\n\nand   a tab\there. ',
    regions: ' Ha Noi ,, Ha Long Bay,  ',
    startHere: '',
  }, saved);
  assert.equal(cur.title, 'Vietnam, slowly');
  assert.equal(cur.shortTitle, 'VN');
  assert.equal(cur.summary, 'Two lines and a tab here.');
  assert.deepEqual(cur.regions, ['Ha Noi', 'Ha Long Bay']);
  assert.equal(cur.startHere, null);
  // Dates and countries go as they are; the countries are a copy, in the order added.
  assert.equal(cur.dateStart, '2026-12-23');
  assert.deepEqual(cur.countries, ['VN', 'JP']);
  assert.notEqual(cur.countries, saved.countries);
});

test('what the form sends is what the server accepts, field for field', () => {
  const edit = toSend(saved, current(untouched(), saved));
  assert.equal('reelPhotos' in edit, false, 'nothing is said of pictures nobody changed');
  const ctx = { photos: groups.flatMap((g) => g.photos.map((p) => p.src)), entrySlugs: entries.map((e) => e.slug), currentHero: saved.hero };
  assert.deepEqual(validateTripEdit(edit, ctx), edit);
  assert.deepEqual([...Object.keys(edit), 'reelPhotos'], Object.keys(LABEL));
});

test('a hero that cannot be shown is kept until another is chosen', () => {
  const heic: State = { ...saved, hero: '/photos/vietnam/day-1/train.heic' };
  // No radio can stand for it, so none is chosen…
  assert.equal(startPick(heic.hero, groups), null);
  assert.equal(pickedHero(null, groups), null);
  // …and the hero stays as saved.
  assert.equal(current({ ...untouched(), hero: null }, heic).hero, '/photos/vietnam/day-1/train.heic');
  // "No hero" is its own choice.
  assert.equal(pickedHero(NO_HERO, groups), '');
  assert.equal(current({ ...untouched(), hero: '' }, heic).hero, null);
  // A photograph replaces it.
  assert.equal(current({ ...untouched(), hero: pickedHero(photoKey(1, 0), groups) }, heic).hero, '/photos/vietnam/day-2/terraces.jpg');
});

test('the radio that starts chosen', () => {
  assert.equal(startPick(null, groups), NO_HERO);
  assert.equal(startPick('', groups), NO_HERO);
  assert.equal(startPick('/photos/vietnam/day-2/terraces.jpg', groups), photoKey(1, 0));
  // In two entries: the last one, as a browser settles radios that all say "checked".
  assert.equal(startPick('/photos/vietnam/day-1/lake.jpg', groups), photoKey(1, 1));
  assert.equal(pickedHero(photoKey(1, 1), groups), '/photos/vietnam/day-1/lake.jpg');
  // Not among the trip's photographs any more: nothing chosen, so it is kept.
  assert.equal(startPick('/photos/elsewhere/gone.jpg', groups), null);
  assert.equal(pickedHero('9:9', groups), null);
});

test('a "start here" entry that has gone shows as (none), and so counts as a change', () => {
  const stale: State = { ...saved, startHere: 'day-9-deleted' };
  const boxes = startBoxes(stale, entries);
  assert.equal(boxes.startHere, '');
  assert.deepEqual(
    changes(stale, current({ ...boxes, hero: pickedHero(startPick(stale.hero, groups), groups) }, stale), names, entries),
    [{ k: 'startHere', label: 'Start here', from: 'day-9-deleted', to: '(none)' }],
  );
  assert.equal(startBoxes({ ...saved, startHere: null }, entries).startHere, '');
  assert.equal(startBoxes(saved, entries).regions, 'Ha Noi, Sa Pa');
});

test('typing over the placeholder counts as rewriting it; spacing alone does not', () => {
  assert.equal(collapse(' a \n b\t\tc '), 'a b c');
  assert.equal(rewritten('North first, then we see.', saved.summary), false);
  assert.equal(rewritten('  North first,\n then   we see. ', saved.summary), false);
  assert.equal(rewritten('North first, then we see!', saved.summary), true);
  assert.equal(rewritten('', saved.summary), true);
});

test('days are counted inclusive, the same as the server counts them', () => {
  assert.equal(daysBetween('2026-12-23', '2026-12-23'), 1);
  assert.equal(daysBetween('2026-12-23', '2027-01-06'), 15);
  assert.equal(daysBetween('2027-01-06', '2026-12-23'), -13);
  // Across a daylight-saving change, where local time would lose an hour.
  assert.equal(daysBetween('2026-03-07', '2026-03-09'), 3);
  for (const [a, b] of [['2026-12-23', '2027-01-06'], ['2024-02-28', '2024-03-01'], ['2027-01-06', '2026-12-23']]) {
    assert.equal(daysBetween(a, b), serverDays(a, b));
  }
  assert.ok(Number.isNaN(daysBetween('', '2027-01-06')));
});

test('the line under the dates', () => {
  assert.deepEqual(dayLine('', '2027-01-06', 120), { text: '' });
  assert.deepEqual(dayLine('2026-12-23', '', 120), { text: '' });
  assert.deepEqual(dayLine('2026-12-23', '2026-12-23', 120), { text: '1 day' });
  assert.deepEqual(dayLine('2026-12-23', '2027-01-06', 120), { text: '15 days' });
  assert.deepEqual(dayLine('2027-01-06', '2026-12-23', 120), { text: 'The last day is before the first.', tone: 'bad' });
  assert.deepEqual(dayLine('2026-12-24', '2026-12-23', 120), { text: 'The last day is before the first.', tone: 'bad' });
  // Exactly the limit is still fine; one more is doubted.
  assert.deepEqual(dayLine('2026-01-01', '2026-04-30', 120), { text: '120 days' });
  assert.deepEqual(dayLine('2026-01-01', '2026-05-01', 120), { text: '121 days — that looks like publish dates, not travel', tone: 'warn' });
});

test('each field is worded for the review', () => {
  const s = (k: keyof State, v: unknown) => show(k, v, names, entries);
  assert.equal(s('title', ''), '(none)');
  assert.equal(s('hero', null), '(none)');
  assert.equal(s('startHere', null), '(none)');
  assert.equal(s('title', 'Vietnam, slowly'), 'Vietnam, slowly');
  assert.equal(s('dateStart', '2026-12-23'), '2026-12-23');
  assert.equal(s('countries', ['VN', 'XX', 'JP']), 'Vietnam, XX, Japan');
  assert.equal(s('countries', []), '');
  assert.equal(s('regions', ['Ha Noi', 'Sa Pa']), 'Ha Noi, Sa Pa');
  assert.equal(s('regions', []), '(none)');
  assert.equal(s('summaryNeedsReview', true), 'still a placeholder');
  assert.equal(s('summaryNeedsReview', false), 'written');
  assert.equal(s('hero', '/photos/vietnam/day-1/lake.jpg'), 'day-1/lake.jpg');
  assert.equal(s('startHere', 'day-2-sa-pa'), 'Up to Sa Pa');
  assert.equal(s('startHere', 'day-9-deleted'), 'day-9-deleted');
});

test('the review lists every field that differs, in the form\'s order', () => {
  const cur = current({
    ...untouched(),
    title: 'Vietnam, slowly', dateEnd: '2027-01-08', countries: ['VN', 'JP', 'LA'], regions: '',
    summary: 'North first, then we see!', needs: true, hero: '', startHere: 'day-2-sa-pa',
  }, saved);
  assert.deepEqual(changes(saved, cur, names, entries), [
    { k: 'title', label: 'Title', from: 'Vietnam! Here we ngo!', to: 'Vietnam, slowly' },
    { k: 'dateEnd', label: 'Last day', from: '2027-01-06', to: '2027-01-08' },
    { k: 'countries', label: 'Countries', from: 'Vietnam, Japan', to: 'Vietnam, Japan, Laos' },
    { k: 'regions', label: 'Regions', from: 'Ha Noi, Sa Pa', to: '(none)' },
    { k: 'summary', label: 'Summary', from: 'North first, then we see.', to: 'North first, then we see!' },
    { k: 'summaryNeedsReview', label: 'Placeholder flag', from: 'written', to: 'still a placeholder' },
    { k: 'hero', label: 'Hero', from: 'day-1/lake.jpg', to: '(none)' },
    { k: 'startHere', label: 'Start here', from: 'Hanoi, at last', to: 'Up to Sa Pa' },
  ]);
  // The same countries in another order is a change: the order is the order they are shown in.
  assert.equal(changes(saved, { ...saved, countries: ['JP', 'VN'] }, names, entries).length, 1);
  // Once saved, what was sent is the new baseline.
  assert.deepEqual(changes(cur, cur, names, entries), []);
});

test('the foot counts what is waiting', () => {
  assert.equal(unsavedLine(0), 'No unsaved changes');
  assert.equal(unsavedLine(1), '1 unsaved change');
  assert.equal(unsavedLine(4), '4 unsaved changes');
});

test('the words after a save', () => {
  assert.equal(savedNote(true, 'abc1234'), 'Published as abc1234. The live site updates in a minute or two.');
  assert.equal(savedNote(false, 'abc1234'), 'Saved on this laptop as abc1234. Publish from the Tags page.');
  assert.equal(savedNote(true, null), 'Nothing needed saving.');
  assert.equal(savedNote(false, undefined), 'Nothing needed saving.');
  assert.match(CONFLICT, /^Nothing was saved: someone else changed this trip since the page loaded\./);
});

test('the pictures for the reel are sent only when they were changed, in the trip’s order', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((n) => `/photos/vietnam/day-1/${n}.jpg`);
  const cur = current({ ...untouched(), reelPhotos: [a, c, d] }, saved);
  const edit = toSend(saved, cur);
  assert.deepEqual(edit.reelPhotos, [a, c, d]);
  const ctx = { photos: [saved.hero!], entrySlugs: entries.map((e) => e.slug), reelMedia: [a, b, c, d] };
  assert.deepEqual(validateTripEdit({ ...edit, reelPhotos: [d, a, c] }, ctx).reelPhotos, [a, c, d]);
  assert.deepEqual(changes(saved, cur, names, entries), [{ k: 'reelPhotos', label: 'Pictures for the reel', from: '(none)', to: '3 pictures' }]);
  // One out and another in leaves as many as there were: the review still says something happened.
  const swapped = current({ ...untouched(), reelPhotos: [a, b, d] }, saved);
  assert.deepEqual(changes(cur, swapped, names, entries).map((x) => [x.from, x.to]), [['3 pictures', '3 pictures, 1 of them new']]);
});

test('a trip with a reel starts from what is in it: those, or none, are nothing to save', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((n) => `/photos/vietnam/day-1/${n}.jpg`);
  const inReel = [a, b, c];
  const boxes = { ...startBoxes(saved, entries, inReel), hero: pickedHero(startPick(saved.hero, groups), groups) };
  assert.deepEqual(boxes.reelPhotos, inReel);
  for (const reelPhotos of [inReel, [c, a, b], []]) {
    const cur = current({ ...boxes, reelPhotos }, saved, inReel);
    assert.deepEqual(changes(saved, cur, names, entries, inReel), []);
    assert.equal('reelPhotos' in toSend(saved, cur), false);
  }
  const more = current({ ...boxes, reelPhotos: [a, b, c, d] }, saved, inReel);
  assert.deepEqual(toSend(saved, more).reelPhotos, [a, b, c, d]);
  assert.deepEqual(changes(saved, more, names, entries, inReel).map((x) => [x.from, x.to]), [['the 3 in its reel', '4 pictures, 1 of them new']]);
});

test('pictures waiting for the next reel can be let go of, with a reel there or without', () => {
  const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((n) => `/photos/vietnam/day-1/${n}.jpg`);
  const has = { ...saved, reelPhotos: [a, b, d] };
  const now = (inReel: string[], reelPhotos: string[]) => {
    const boxes = { ...startBoxes(has, entries, inReel), hero: pickedHero(startPick(has.hero, groups), groups) };
    assert.deepEqual(boxes.reelPhotos, has.reelPhotos);
    const cur = current({ ...boxes, reelPhotos }, has, inReel);
    return [toSend(has, cur).reelPhotos, ...changes(has, cur, names, entries, inReel).map((x) => x.to)];
  };
  assert.deepEqual(now([a, b, c], []), [[], 'the 3 in its reel']);
  assert.deepEqual(now([a, b, c], [a, b, c]), [[], 'the 3 in its reel']);
  assert.deepEqual(now([], []), [[], '(none)']);
});

test('the page says where the pictures for the reel stand', () => {
  const say = (chosen: string[], inReel: string[] = [], isSaved = true) => reelLine({ chosen, inReel, saved: isSaved, least: 3, button: 'Review & publish' });
  assert.match(say([]), /^None chosen yet, so the site picks/);
  assert.match(say([], ['a', 'b', 'c']), /stays as it is/);
  assert.equal(say(['a']), '1 picture chosen. A reel needs at least 3, so it isn’t used yet.');
  assert.equal(say(['a', 'b']), '2 pictures chosen. A reel needs at least 3, so they aren’t used yet.');
  assert.match(say(['a', 'b', 'c'], [], false), /^3 pictures chosen\. Press “Review & publish”/);
  assert.match(say(['a', 'b', 'c']), /Open the trip reel/);
  assert.equal(say(['c', 'a', 'b'], ['a', 'b', 'c']), 'The 3 pictures in the trip’s reel.');
  // Nothing unsaved goes without saying what to press: the way to the reel is shut until then.
  for (const [chosen, inReel] of [[[], []], [[], ['a', 'b', 'c']], [['a'], []], [['a', 'b'], []], [['a', 'b', 'c'], ['a', 'b', 'c']]]) {
    assert.match(say(chosen, inReel, false), /\. Press “Review & publish” below to keep (it|them|it that way), then open the trip reel\.$/);
    assert.doesNotMatch(say(chosen, inReel), /Press/);
  }
  // One of its photos has been taken off the trip since.
  assert.equal(say(['a', 'b'], ['a', 'b']), 'The 2 pictures in the trip’s reel.');
});
