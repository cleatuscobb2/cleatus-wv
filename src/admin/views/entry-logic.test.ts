import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBody, renderPreview } from '../mdx.ts';
import { tripSlugOf as serverTripSlugOf, validateNewTrip } from '../trip-new.ts';
import {
  PHOTO_SIZES, arrive, conflictNote, flashFor, followSpot, holdAt, keptNote, metersOf, newTripId, newTripProblem, nextNumber, photoLine, photosIn, putIn, readFlash, resize,
  retarget, retargetSpot, reviewChanges, savedNote, slugProblem, slugify, stopTrouble, titleOf, tripSlugOf, uniqueSlug, videosTakenOut,
  type NewTrip, type ReviewFacts, type Held,
} from './entry-logic.ts';

// ---- web addresses -----------------------------------------------------------------------

test('a title is saved with single spaces and none at the ends', () => {
  assert.equal(titleOf('  Day  one:\tthe\n walk in  '), 'Day one: the walk in');
  assert.equal(titleOf('   '), '');
});

test('an entry web address comes from its title', () => {
  assert.equal(slugify('A quick night layover in Taipei'), 'a-quick-night-layover-in-taipei');
  assert.equal(slugify('  ¡Hola! Día 2 — Bogotá  '), 'hola-d-a-2-bogot');
  assert.equal(slugify('---'), '');
  assert.equal(slugify('x'.repeat(120)).length, 80);
});

test('a web address already used in the trip gets a number', () => {
  assert.equal(uniqueSlug('hanoi', []), 'hanoi');
  assert.equal(uniqueSlug('hanoi', ['hanoi']), 'hanoi-2');
  assert.equal(uniqueSlug('hanoi', ['hanoi', 'hanoi-2', 'hanoi-3']), 'hanoi-4');
  // No title yet: it is "entry" until there is one.
  assert.equal(uniqueSlug('', []), 'entry');
});

test('with no title and "entry" taken the address is one the page refuses, as it always was', () => {
  // The old page did this too: the bar then says what is wrong, and nothing can be saved until there is a title.
  const slug = uniqueSlug('', ['entry']);
  assert.equal(slug, '-2');
  assert.equal(slugProblem(slug, ['entry']), 'The web address can only use a–z, 0–9 and single hyphens.');
});

test('what is wrong with a web address, in the order the page checks', () => {
  assert.equal(slugProblem('', []), 'Give it a title (or a web address).');
  assert.equal(slugProblem('two--hyphens', []), 'The web address can only use a–z, 0–9 and single hyphens.');
  assert.equal(slugProblem('-leading', []), 'The web address can only use a–z, 0–9 and single hyphens.');
  assert.equal(slugProblem('trailing-', []), 'The web address can only use a–z, 0–9 and single hyphens.');
  assert.equal(slugProblem('hanoi', ['hanoi']), 'That web address is already used in this trip.');
  assert.equal(slugProblem('hanoi', ['hue']), null);
  assert.equal(slugProblem('day-2', []), null);
});

test('a trip web address is made by the same rule as the server uses', () => {
  for (const title of [
    'Torres del Paine 2027', 'Côte d’Ivoire & São Tomé', '  --Ünïcödé--  ', 'x'.repeat(59) + ' y z', '北京', '', 'K2 & SE Asia', 'A/B: c_d',
    `${'ab '.repeat(19)}ab-`,
  ]) {
    assert.equal(tripSlugOf(title), serverTripSlugOf(title), title);
  }
  assert.equal(tripSlugOf('Torres del Paine 2027'), 'torres-del-paine-2027');
  assert.equal(tripSlugOf('Côte d’Ivoire'), 'cote-d-ivoire');
});

test('a new trip takes an address nobody has used', () => {
  assert.equal(newTripId('Japan', []), 'japan');
  assert.equal(newTripId('Japan', ['japan']), 'japan-2');
  assert.equal(newTripId('Japan', ['japan', 'japan-2']), 'japan-3');
  assert.equal(newTripId('北京', []), 'trip');
  assert.equal(newTripId('', ['trip']), 'trip-2');
});

test('what is missing from a new trip, in the order the form asks', () => {
  const ok = { title: 'Torres del Paine 2027', shortTitle: 'Patagonia III', start: '2027-01-10', end: '2027-02-01', countries: ['CL'] };
  assert.equal(newTripProblem(ok), null);
  assert.equal(newTripProblem({ ...ok, end: '' }), null);
  assert.equal(newTripProblem({ ...ok, end: ok.start }), null);
  assert.equal(newTripProblem({ ...ok, title: '', shortTitle: '', start: '', countries: [] }), 'Give the trip a title.');
  assert.equal(newTripProblem({ ...ok, shortTitle: 'x'.repeat(41), start: '', countries: [] }), 'That title is long for menus — give it a short name (40 characters at most).');
  assert.equal(newTripProblem({ ...ok, shortTitle: 'x'.repeat(40) }), null);
  assert.equal(newTripProblem({ ...ok, start: '', countries: [] }), 'When does it start?');
  assert.equal(newTripProblem({ ...ok, end: '2027-01-09', countries: [] }), 'It ends before it starts.');
  assert.equal(newTripProblem({ ...ok, countries: [] }), 'Add at least one country.');
});

test('a trip the form lets through is one the server takes', () => {
  // The form's own checks are for the author's sake; the server's are the rule. What passes here must pass there.
  const title = 'Torres del Paine 2027';
  const trip: NewTrip = {
    id: newTripId(title, ['patagonia']), title, shortTitle: title, dateStart: '2027-01-10', dateEnd: '2027-01-10', countries: ['CL'], summary: '',
  };
  assert.equal(newTripProblem({ title: trip.title, shortTitle: trip.shortTitle, start: trip.dateStart, end: '', countries: trip.countries }), null);
  const taken = validateNewTrip(trip, ['patagonia']);
  assert.equal(taken.id, 'torres-del-paine-2027');
  assert.equal(taken.title, title);
});

// ---- how it felt ---------------------------------------------------------------------------

test('only rated feelings are sent, as numbers, in the meters\' own order', () => {
  const order = ['stress', 'danger', 'effort', 'awe', 'fun'];
  assert.deepEqual(metersOf({ stress: '', danger: '', effort: '', awe: '', fun: '' }, order), {});
  assert.equal(JSON.stringify(metersOf({ fun: '3', stress: '0', awe: '', danger: '', effort: '2' }, order)), '{"stress":0,"effort":2,"fun":3}');
  // A box that isn't there counts as not rated.
  assert.deepEqual(metersOf({ awe: '1' }, order), { awe: 1 });
});

// ---- photographs ---------------------------------------------------------------------------

test('the next photo number is one past everything in the folder, the text and the uploads', () => {
  assert.equal(nextNumber([], '', []), 1);
  assert.equal(nextNumber(['01-a.jpg', '02-b.jpg', '_coords.json'], '', []), 3);
  assert.equal(nextNumber(['01-a.jpg'], '<Photo src="/photos/t/s/07-old.jpg" caption="" />', []), 8);
  assert.equal(nextNumber(['01-a.jpg'], '', ['/photos/t/s/04-new.jpg', '/photos/t/s/05-new.jpg']), 6);
  assert.equal(nextNumber(['03-a.JPG'], 'see /photos/t/s/012-b.PNG" and /photos/t/s/9-c.jpg"', ['/photos/t/s/02-x.jpg']), 13);
  // A number in the prose is not a photo.
  assert.equal(nextNumber([], 'We walked 40 km and climbed 3000 m.', []), 1);
});

/**
 * A text box, as the entry editor uses one: `|` is the cursor (two of them, a selection). What is
 * chosen with `choose()` goes in with `arrive()`, whatever is typed between.
 */
function writing(shown: string) {
  const [a, b, c] = shown.split('|');
  let text = [a, b, c ?? ''].join('');
  let [start, end] = [a.length, a.length + (c == null ? 0 : b.length)];
  const places: Held[] = [];
  const follow = (cursor?: number) => { for (const p of places) p.spot = followSpot(p.spot, text, cursor); };
  const box = {
    show: () => (start === end ? `${text.slice(0, start)}|${text.slice(start)}` : `${text.slice(0, start)}|${text.slice(start, end)}|${text.slice(end)}`),
    cursor(before: string) { start = end = text.indexOf(before); assert.ok(start >= 0, before); return box; },
    type(words: string) {
      for (const letter of words) { text = text.slice(0, start) + letter + text.slice(end); start = end = start + 1; follow(end); }
      return box;
    },
    erase(n: number) { for (; n; n--) { text = text.slice(0, end - 1) + text.slice(end); start = end = end - 1; follow(end); } return box; },
    choose(): Held { const p = holdAt(text, end); places.push(p); return p; },
    arrive(p: Held, line: string, focused = true) {
      const next = arrive(places, p, line, { text, start, end, focused });
      text = text.slice(0, next.from) + next.put + text.slice(next.to);
      [start, end] = [next.start, next.end];
      for (const held of places) assert.equal(held.spot.text, text);
      return box;
    },
    address(from: string, to: string) { for (const p of places) { p.spot = retargetSpot(p.spot, from, to); p.text = retarget(p.text, from, to); } text = retarget(text, from, to); start = end = text.length; return box; },
  };
  return box;
}
const V = '<Video src="/photos/t/s/01-a.jpg" caption="" />';
const W = '<Photo src="/photos/t/s/02-b.jpg" caption="" />';

test('a photo line goes in as its own paragraph where the cursor is, and the cursor just after it', () => {
  for (const [before, after] of [
    ['|', `${V}|\n`],
    ['First.|', `First.\n\n${V}|\n`],
    ['First.|\n\nSecond.', `First.\n\n${V}|\n\nSecond.`],
    ['First.\n\n|Second.', `First.\n\n${V}|\n\nSecond.`],
    ['First.| Second.', `First.\n\n${V}|\n\nSecond.`],
    // Space either side of the cursor is tidied away, so there is exactly one blank line each side.
    ['First.  \n|\n\n  Second.', `First.\n\n${V}|\n\nSecond.`],
    ['|Second.', `${V}|\n\nSecond.`],
  ]) { const box = writing(before); assert.equal(box.arrive(box.choose(), V).show(), after); }
  // Photos chosen together follow one another.
  const box = writing('First.|\n\nSecond.');
  const p = box.choose();
  assert.equal(box.arrive(p, V).arrive(p, W).show(), `First.\n\n${V}\n\n${W}|\n\nSecond.`);
});

test('a video arriving in the middle of a sentence goes under it, and the sentence goes on', () => {
  let box = writing('We wen|');
  let p = box.choose();
  box.type('t out on the ').arrive(p, V);
  assert.equal(box.show(), `We went out on the |\n\n${V}\n`);
  assert.equal(box.type('lake.').show(), `We went out on the lake.|\n\n${V}\n`);
  box = writing('We wen|\n\nThen home.');
  p = box.choose();
  assert.equal(box.type('t ').arrive(p, V).type('out.').show(), `We went out.|\n\n${V}\n\nThen home.`);
});

test('pressing Enter while it uploads loses nothing: the video goes above the new paragraph', () => {
  for (const enters of ['\n', '\n\n']) {
    for (const [below, tail] of [['', ''], ['\n\nLater.', '\n\nLater.']]) {
      const box = writing(`We went out.|${below}`);
      const p = box.choose();
      box.type(enters).arrive(p, V).type('Then home.');
      assert.equal(box.show(), `We went out.\n\n${V}\n\nThen home.|${tail}`);
    }
  }
  // Within a batch too: the first is in, they press Enter and carry on, and the second arrives.
  let box = writing('One.|');
  let p = box.choose();
  assert.equal(box.arrive(p, V).type('\n\n').arrive(p, W).type('Two.').show(), `One.\n\n${V}\n\n${W}\n\nTwo.|`);
  box = writing('One.|');
  p = box.choose();
  assert.equal(box.arrive(p, V).type('\n\nTwo').arrive(p, W).type('.').show(), `One.\n\n${V}\n\n${W}\n\nTwo.|\n`);
});

test('three chosen together, with a new line begun after the first', () => {
  const X = '<Photo src="/photos/t/s/03-c.jpg" caption="" />';
  const box = writing('One.|');
  const p = box.choose();
  box.arrive(p, V).type('\n\n').arrive(p, W).arrive(p, X).type('Two.');
  assert.equal(box.show(), `One.\n\n${V}\n\n${W}\n\n${X}\n\nTwo.|`);
});

test('two lots chosen for the same place go in the order they were chosen, whichever is up first', () => {
  for (const turned of [false, true]) {
    const box = writing('One.|\n\nTwo.');
    const a = box.choose();
    const b = box.choose();
    if (turned) box.arrive(b, W).arrive(a, V); else box.arrive(a, V).arrive(b, W);
    assert.equal(box.show(), `One.\n\n${V}\n\n${W}|\n\nTwo.`);
  }
});

test('deleting the paragraph a video was chosen in leaves it where that was', () => {
  const spot = holdAt('Up.\n\nGone now.\n\nDown.', 'Up.\n\nGone now.'.length).spot;
  const put = putIn(followSpot(spot, 'Up.\n\nDown.', 5), V, { start: 5, end: 5 }, true);
  assert.equal(put.spot.text, `Up.\n\n${V}\n\nDown.`);
  assert.equal(put.spot.text.slice(put.start), 'Down.');
});

test('a video chosen on an empty line goes there, above what is written next', () => {
  const box = writing('One.\n\n|');
  const p = box.choose();
  assert.equal(box.type('Then we').arrive(p, V).type(' left.').show(), `One.\n\n${V}\n\nThen we left.|`);
});

test('writing somewhere else is never touched by a video arriving', () => {
  const start = 'One.|\n\nTwo.\n\nThree.';
  let box = writing(start);
  let p = box.choose();
  assert.equal(box.cursor('\n\nThree').type(' And').arrive(p, V).type(' so.').show(), `One.\n\n${V}\n\nTwo. And so.|\n\nThree.`);
  box = writing('One.\n\nTwo.|\n\nThree.');
  p = box.choose();
  assert.equal(box.cursor('One').type('Before. ').arrive(p, V).type('Yes. ').show(), `Before. Yes. |One.\n\nTwo.\n\n${V}\n\nThree.`);
  // The words it stood in were deleted: it goes where they were.
  box = writing('Up.\n\nGone|');
  p = box.choose();
  assert.equal(box.erase(6).arrive(p, V, false).show(), `Up.\n\n${V}|\n`);
  // A new paragraph typed just above it stays above it.
  box = writing('One.\n\n|Two.');
  p = box.choose();
  assert.equal(box.cursor('\n\nTwo').type('\n\nNew.').arrive(p, V).show(), `One.\n\nNew.|\n\n${V}\n\nTwo.`);
  // Words selected on both sides of it are let go of, so the next key can't delete the video with them.
  box = writing('One.|');
  p = box.choose();
  const held = putIn(followSpot(p.spot, 'One.\n\nTwo.'), V, { start: 2, end: 8 }, true);
  assert.equal(held.start, held.end);
});

test('a photo’s own line is never cut in two', () => {
  const box = writing(`Up.\n\n${W.replace('caption=""', 'caption="Boats|"')}\n\nDown.`);
  const p = box.choose();
  assert.equal(box.type(' at').arrive(p, V).type(' dawn').show(), `Up.\n\n${W.replace('caption=""', 'caption="Boats at dawn|"')}\n\n${V}\n\nDown.`);
});

test('two lots chosen in two places each go to their own', () => {
  const box = writing('One.|\n\nTwo.');
  const first = box.choose();
  const second = box.cursor('Two').type('2 ').choose();
  box.arrive(second, W).arrive(first, V);
  assert.match(box.show().replace('|', ''), new RegExp(`^One\\.\n\n${V}\n\n2\n\n${W}\n\nTwo\\.$`));
});

test('the place holds when the entry’s address changes, with photos on both sides of it', () => {
  const at = (slug: string, n: string) => `<Photo src="/photos/t/${slug}/${n}.jpg" caption="" />`;
  for (const mark of ['|Middle.', 'Middle.|']) {
    const box = writing(`${at('old', '01-a')}\n\n${mark}\n\n${at('old', '02-b')}\n`);
    const p = box.choose();
    box.address('/photos/t/old/', '/photos/t/a-much-longer-name/').arrive(p, V, false);
    const new1 = at('a-much-longer-name', '01-a'); const new2 = at('a-much-longer-name', '02-b');
    assert.equal(box.show().replace('|', ''), mark[0] === '|' ? `${new1}\n\n${V}\n\nMiddle.\n\n${new2}\n` : `${new1}\n\nMiddle.\n\n${V}\n\n${new2}\n`);
  }
});

test('photo paths in the text follow the entry when its address changes', () => {
  const body = 'Text\n\n<Photo src="/photos/t/entry/01-a.jpg" caption="" />\n\n<Photo src="/photos/t/other/02-b.jpg" caption="/photos/t/entry/" />\n';
  assert.equal(
    retarget(body, '/photos/t/entry/', '/photos/t/hanoi/'),
    'Text\n\n<Photo src="/photos/t/hanoi/01-a.jpg" caption="" />\n\n<Photo src="/photos/t/other/02-b.jpg" caption="/photos/t/entry/" />\n',
  );
  assert.equal(retarget(body, '/photos/x/', '/photos/y/'), body);
});

// ---- what a save says ----------------------------------------------------------------------

// ---- photo sizes ---------------------------------------------------------------------------

const ENTRY = `We left at five.

<Photo src="/photos/t/e/01-van.jpg" caption="" />

Then the hills.

<Photo src="/photos/t/e/02-frogs.jpg" alt="Frogs" caption='Legs, "fresh" > 5' size="small" />
`;

test('the photos in a text, in order, with what is known of each', () => {
  assert.deepEqual(photosIn(ENTRY).map(({ src, caption, size }) => ({ src, caption, size })), [
    { src: '/photos/t/e/01-van.jpg', caption: '', size: 'full' },
    { src: '/photos/t/e/02-frogs.jpg', caption: 'Legs, "fresh" > 5', size: 'small' },
  ]);
  assert.deepEqual(photosIn('No photos, only <PhotoPair /> and words.'), []);
  // The sizes a line could be given by hand before there were buttons are all as wide as the text.
  for (const old of ['text', 'wide', 'full']) assert.equal(photosIn(`<Photo src="/photos/a.jpg" size="${old}" />`)[0].size, 'full');
});

test('a photo line still being typed doesn’t swallow the one after it', () => {
  const half = `<Photo src="/photos/t/e/01-van.jpg caption="" />\n\n${photoLine('/photos/t/e/02-b.jpg', 'medium')}`;
  assert.deepEqual(photosIn(half).at(-1), { ...photosIn(half).at(-1), src: '/photos/t/e/02-b.jpg', size: 'medium' });
});

test('changing a photo’s size touches that photo and nothing else', () => {
  const small = resize(ENTRY, 0, 'small');
  assert.equal(small, ENTRY.replace('01-van.jpg" caption="" />', '01-van.jpg" caption="" size="small" />'));
  assert.equal(resize(small, 0, 'medium'), small.replace('caption="" size="small"', 'caption="" size="medium"'));
  // Full is how a photo has always been, so its line goes back to just what it was.
  assert.equal(resize(small, 0, 'full'), ENTRY);
  assert.equal(resize(ENTRY, 1, 'full'), ENTRY.replace(' size="small" />', ' />'));
  // No such photo, or already that size: the text as it stands.
  assert.equal(resize(ENTRY, 5, 'small'), ENTRY);
  assert.equal(resize('<Photo src="/photos/a.jpg" size="text" />', 0, 'full'), '<Photo src="/photos/a.jpg" size="text" />');
});

test('the same photo twice can be two sizes, and words about a size are left alone', () => {
  const twice = `${photoLine('/photos/a.jpg', 'full')}\n\n${photoLine('/photos/a.jpg', 'full')}`;
  assert.deepEqual(photosIn(resize(twice, 1, 'small')).map((p) => p.size), ['full', 'small']);
  const wordy = `<Photo src="/photos/a.jpg" caption='A sign: size="small"' />`;
  assert.equal(photosIn(wordy)[0].size, 'full');
  assert.equal(resize(wordy, 0, 'medium'), `<Photo src="/photos/a.jpg" caption='A sign: size="small"' size="medium" />`);
});

test('a new photo goes in at the size chosen, and the site takes every size there is', () => {
  assert.equal(photoLine('/photos/t/e/01-a.jpg', 'full'), '<Photo src="/photos/t/e/01-a.jpg" caption="" />');
  assert.equal(photoLine('/photos/t/e/01-a.jpg', 'small'), '<Photo src="/photos/t/e/01-a.jpg" caption="" size="small" />');
  for (const { value } of PHOTO_SIZES) {
    const { problems, tree } = checkBody(photoLine('/photos/t/e/01-a.jpg', value));
    assert.deepEqual(problems, []);
    // The preview draws it at that size too.
    assert.match(renderPreview(tree!), new RegExp(`photo--${value === 'full' ? 'wide' : value}"`));
  }
});

test('a video is listed, sized and written as a photo is', () => {
  const src = '/photos/t/e/03-boats.jpg';
  assert.equal(photoLine(src, 'full', 'Video'), `<Video src="${src}" caption="" />`);
  const body = `${ENTRY}\n${photoLine(src, 'small', 'Video')}\n`;
  assert.deepEqual(photosIn(body).map((p) => [p.kind, p.src, p.size]), [
    ['Photo', '/photos/t/e/01-van.jpg', 'full'], ['Photo', '/photos/t/e/02-frogs.jpg', 'small'], ['Video', src, 'small'],
  ]);
  assert.equal(resize(body, 2, 'full'), `${ENTRY}\n${photoLine(src, 'full', 'Video')}\n`);
  for (const { value } of PHOTO_SIZES) assert.deepEqual(checkBody(photoLine(src, value, 'Video')).problems, []);
});

test('the videos a save will delete: this entry’s own, no longer in its text', () => {
  const at = '/photos/t/e/';
  const [a, b, theirs] = [`${at}01-a.jpg`, `${at}02-b.jpg`, '/photos/t/other/01-c.jpg'].map((s) => photoLine(s, 'full', 'Video'));
  assert.deepEqual(videosTakenOut(`${a}\n\n${b}\n\n${theirs}\n\n${photoLine(`${at}09-z.jpg`, 'full')}`, b, at), [`${at}01-a.jpg`]);
  assert.deepEqual(videosTakenOut(a, a.replace('caption=""', 'caption="Boats"'), at), []);
  assert.deepEqual(videosTakenOut('Words.', a, at), []);
});

test('what a save says afterwards', () => {
  assert.equal(savedNote({}, false, true), 'Nothing needed saving.');
  assert.equal(savedNote({ commit: 'abc1234' }, true, true), "Saved as a draft (abc1234). It isn't on the site until you untick Draft.");
  assert.equal(savedNote({ commit: 'abc1234' }, true, false), "Saved as a draft (abc1234). It isn't on the site until you untick Draft.");
  assert.equal(savedNote({ commit: 'abc1234' }, false, true), 'Published as abc1234. The live site updates in a minute or two.');
  assert.equal(savedNote({ commit: 'abc1234' }, false, false), 'Saved on this laptop as abc1234. Publish from the Tags page.');
});

test('photo positions left off the map are owned up to, with why', () => {
  assert.equal(keptNote({ commit: 'a' }), '');
  assert.equal(keptNote({ positionsLeftOff: 0 }), '');
  assert.equal(keptNote({ positionsLeftOff: 1 }), " One photo's position was left off the map: outside this trip's countries, or too close to home.");
  assert.equal(keptNote({ positionsLeftOff: 3 }), " 3 photos' positions were left off the map: outside this trip's countries, or too close to home.");
  assert.equal(
    keptNote({ positionsLeftOff: 2, positionsLeftOffWhy: 'config' }),
    " 2 photos' positions were left off the map: the HOME_ZONES setting can't be read, so nothing could be checked against it.",
  );
});

test('why nothing was saved when something was in the way', () => {
  assert.match(conflictNote(false, false), /^Nothing was saved: someone else changed this entry since the page loaded\./);
  assert.match(conflictNote(true, false), /^Nothing was saved: an entry with that web address — or one of those photo names — already exists\./);
  assert.match(conflictNote(true, true), /^Nothing was saved: someone has just started a trip at that web address\. Choose New trip… again/);
  // An entry that exists is never told about a new trip.
  assert.equal(conflictNote(false, true), conflictNote(false, false));
});

test('a new entry\'s save leaves a note for the editor it moves to', () => {
  const at = 1_800_000_000_000;
  const raw = flashFor(at, '/admin/entry/t/hanoi', 'Published as abc1234. The live site updates in a minute or two.');
  assert.equal(raw, `${at}|/admin/entry/t/hanoi|Published as abc1234. The live site updates in a minute or two.`);
  // Still on /admin/new a moment later (the dev server reloaded the page first): go on to the entry.
  assert.deepEqual(readFlash(raw, at + 2_000, true), { kind: 'forward', href: '/admin/entry/t/hanoi' });
  // Arrived: show it, and keep it without the address so a fresh "New entry" right after stays put.
  const there = readFlash(raw, at + 2_000, false);
  assert.deepEqual(there, {
    kind: 'note', note: 'Published as abc1234. The live site updates in a minute or two.',
    keep: `${at}||Published as abc1234. The live site updates in a minute or two.`,
  });
  assert.equal(there.kind === 'note' && readFlash(there.keep, at + 3_000, true).kind, 'note');
  // Fifteen seconds on it is forgotten.
  assert.deepEqual(readFlash(raw, at + 15_000, false), { kind: 'stale' });
  assert.deepEqual(readFlash(raw, at + 14_999, false).kind, 'note');
  assert.deepEqual(readFlash(null, at, true), { kind: 'stale' });
  assert.deepEqual(readFlash('', at, false), { kind: 'stale' });
});

test('a note with a bar in it comes through whole, and only an editor address is followed', () => {
  const at = 1_800_000_000_000;
  const there = readFlash(flashFor(at, '/admin/entry/t/s', 'a | b | c'), at, false);
  assert.equal(there.kind === 'note' && there.note, 'a | b | c');
  // An address that is not an entry's editor is never gone to.
  assert.equal(readFlash(flashFor(at, 'https://example.com/', 'x'), at, true).kind, 'note');
  assert.equal(readFlash(flashFor(at, '/admin/pictures', 'x'), at, true).kind, 'note');
});

// ---- the review ----------------------------------------------------------------------------

const tagLabel = (t: string) => ({ food: '🍜 Food', cities: '🏙️ Cities' })[t] ?? t;
const meterLabel = (m: string) => ({ stress: '😬 Stress', fun: '🎉 Fun' })[m] ?? m;
const base: ReviewFacts = {
  isNew: false, title: 'Hanoi', origTitle: 'Hanoi', trip: 'vietnam', slug: 'hanoi', newTrip: null,
  countryName: (c) => ({ VN: 'Vietnam', LA: 'Laos' })[c] ?? c,
  tags: ['food'], cried: false, origTags: ['food'], origCried: false, tagLabel,
  meters: { fun: 2 }, origMeters: { fun: 2 }, meterOrder: ['stress', 'fun'], meterLabel,
  place: { name: 'Hanoi', lat: 21.0285, lng: 105.8542 }, origPlace: { name: 'Hanoi', lat: 21.0285, lng: 105.8542 },
  way: '', origWay: '', via: [], origVia: [], wayLabel: (w) => ({ plane: '✈️ Plane', bus: '🚌 Bus' })[w] ?? w,
  draft: false, origDraft: false, photos: [], videosOut: 0, videosWaiting: 0,
};

test('an entry with nothing changed but its text has no lines in the review', () => {
  assert.deepEqual(reviewChanges(base), []);
});

test('each thing that changed in an entry is one line: what it was, what it is', () => {
  const out = reviewChanges({
    ...base,
    title: 'Hanoi, at last', tags: ['food', 'cities'], cried: true, meters: { stress: 1, fun: 3 },
    place: { name: 'Old Quarter' }, draft: true,
    photos: [{ url: 'blob:a', placed: true }, { url: 'blob:b', placed: false }],
  });
  assert.deepEqual(out, [
    { label: 'Title', was: 'Hanoi', now: 'Hanoi, at last' },
    { label: 'Tags', was: '🍜 Food', now: '🍜 Food, 🏙️ Cities, Beth cried' },
    { label: 'How it felt', was: '🎉 Fun 2', now: '😬 Stress 1, 🎉 Fun 3' },
    { label: 'Where', was: 'Hanoi (on the map)', now: 'Old Quarter' },
    { label: 'Status', plain: 'Draft — kept off the site' },
    { label: 'Photos', now: '2 new', facts: ['1 with a position for the map'], thumbs: ['blob:a', 'blob:b'] },
  ]);
});

test('nothing where there was something is said in words', () => {
  const out = reviewChanges({ ...base, tags: [], meters: {}, place: null, origDraft: true });
  assert.deepEqual(out, [
    { label: 'Tags', was: '🍜 Food', now: 'none' },
    { label: 'How it felt', was: '🎉 Fun 2', now: 'not rated' },
    { label: 'Where', was: 'Hanoi (on the map)', now: 'nowhere' },
    { label: 'Status', now: 'Published on the site' },
  ]);
});

test('how they got there is a line of its own: chosen, changed or taken off', () => {
  assert.deepEqual(reviewChanges({ ...base, way: 'plane' }), [{ label: 'How you got here', was: 'not said', now: '✈️ Plane' }]);
  assert.deepEqual(reviewChanges({ ...base, origWay: 'plane', way: 'bus' }), [{ label: 'How you got here', was: '✈️ Plane', now: '🚌 Bus' }]);
  assert.deepEqual(reviewChanges({ ...base, origWay: 'plane' }), [{ label: 'How you got here', was: '✈️ Plane', now: 'not said' }]);
});

test('a layover is spelt out a leg at a time', () => {
  const [doha, hue] = [{ name: 'Doha', lat: 25.29, lng: 51.53, by: 'plane' as const }, { name: 'Hue', lat: 16.46, lng: 107.59 }];
  const said = '✈️ Plane to Doha, to Hue, 🚌 Bus to here';
  const line = (over: Partial<ReviewFacts>) => reviewChanges({ ...base, ...over });
  assert.deepEqual(line({ way: 'bus', via: [doha, hue] }), [{ label: 'How you got here', was: 'not said', now: said }]);
  assert.deepEqual(line({ origWay: 'bus', origVia: [doha, hue], way: 'bus' }), [{ label: 'How you got here', was: said, now: '🚌 Bus' }]);
  assert.deepEqual(line({ via: [doha] })[0].now, '✈️ Plane to Doha, to here');
  // The same words for a different spot would read as no change at all.
  assert.deepEqual(line({ via: [{ ...doha, lat: 25 }], origVia: [doha] }), [{ label: 'How you got here', plain: '✈️ Plane to Doha, to here (a stop moved on the map)' }]);
  assert.deepEqual(line({ way: 'bus', origWay: 'bus', via: [doha], origVia: [{ ...doha }] }), []);
});

test('a stop on the way wants a name and a place; an empty one is no stop', () => {
  const done = { name: 'Doha', placed: true, by: '' };
  assert.equal(stopTrouble([]), null);
  assert.equal(stopTrouble([done, { name: '', placed: false, by: '' }]), null);
  assert.equal(stopTrouble([done, { name: 'Hue', placed: false, by: 'bus' }]), 'Find Hue on the map, or remove that stop');
  assert.equal(stopTrouble([done, { name: '', placed: true, by: '' }]), 'Give stop 2 a name, or remove it');
  assert.equal(stopTrouble([{ name: '', placed: false, by: 'plane' }]), 'Give stop 1 a name, or remove it');
});

test('photos with no positions say only how many', () => {
  assert.deepEqual(reviewChanges({ ...base, photos: [{ url: 'blob:a', placed: false }] }), [{ label: 'Photos', now: '1 new', thumbs: ['blob:a'] }]);
  // Videos are counted apart, by their stills; and one taken out is said to be deleted, for it is.
  assert.deepEqual(reviewChanges({ ...base, photos: [{ url: 'blob:a', placed: false }, { url: 'blob:v', placed: false, video: true }], videosOut: 0 }), [
    { label: 'Photos', now: '1 new', thumbs: ['blob:a'] }, { label: 'Video', now: '1 new', thumbs: ['blob:v'] },
  ]);
  assert.deepEqual(reviewChanges({ ...base, videosOut: 2 }), [{ label: 'Video', plain: '2 taken out, and deleted from the site' }]);
  assert.deepEqual(reviewChanges({ ...base, videosWaiting: 1 }), [{ label: 'Not included', plain: '1 video that hasn’t uploaded' }]);
});

test('a new entry says where it will live, its tags and its status, whatever they are', () => {
  const fresh: ReviewFacts = {
    ...base, isNew: true, title: 'Hanoi', origTitle: '', tags: [], origTags: [], meters: {}, origMeters: {}, place: null, origPlace: null, draft: false,
  };
  assert.deepEqual(reviewChanges(fresh), [
    { label: 'New', now: 'Hanoi', after: 'at /vietnam/hanoi/' },
    { label: 'Tags', plain: 'none' },
    { label: 'Status', now: 'Published on the site' },
  ]);
  // What it has is shown as new: nothing "was".
  assert.deepEqual(reviewChanges({ ...fresh, tags: ['food'], meters: { fun: 3 }, place: { name: 'Hanoi', lat: 21.0285, lng: 105.8542 }, draft: true }), [
    { label: 'New', now: 'Hanoi', after: 'at /vietnam/hanoi/' },
    { label: 'Tags', plain: '🍜 Food' },
    { label: 'How it felt', now: '🎉 Fun 3' },
    { label: 'Where', now: 'Hanoi (on the map)' },
    { label: 'Status', plain: 'Draft — kept off the site' },
  ]);
});

test('a new trip is the second line, with its dates, its countries and what is still to write', () => {
  const trip: NewTrip = { id: 'indochina-2027', title: 'Indochina 2027', shortTitle: 'Indochina', dateStart: '2027-03-01', dateEnd: '2027-04-02', countries: ['VN', 'LA'], summary: '' };
  const fresh: ReviewFacts = {
    ...base, isNew: true, trip: trip.id, newTrip: trip, origTitle: '', origTags: [], tags: [], meters: {}, origMeters: {}, place: null, origPlace: null,
  };
  const out = reviewChanges(fresh);
  assert.deepEqual(out.map((c) => c.label), ['New', 'New trip', 'Tags', 'Status']);
  assert.deepEqual(out[1], {
    label: 'New trip', now: 'Indochina 2027', after: 'at /indochina-2027/',
    facts: ['2027-03-01 → 2027-04-02', 'Vietnam, Laos', 'summary to write later'],
  });
  // One day, and a summary already written: just the day and the countries.
  const day = reviewChanges({ ...fresh, newTrip: { ...trip, dateEnd: trip.dateStart, summary: 'Two sentences.' } })[1];
  assert.deepEqual(day.facts, ['2027-03-01', 'Vietnam, Laos']);
});
