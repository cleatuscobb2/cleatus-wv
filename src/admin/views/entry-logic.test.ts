import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBody, renderPreview } from '../mdx.ts';
import { tripSlugOf as serverTripSlugOf, validateNewTrip } from '../trip-new.ts';
import {
  PHOTO_SIZES, conflictNote, flashFor, followSpot, insertAt, keptNote, landing, lineUnder, metersOf, newTripId, newTripProblem, nextNumber, photoLine, photosIn, readFlash, resize,
  retarget, reviewChanges, savedNote, slugProblem, slugify, spotAt, titleOf, tripSlugOf, uniqueSlug, videosTakenOut,
  type NewTrip, type ReviewFacts,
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

test('a photo line goes in as its own paragraph where the cursor is', () => {
  const line = '<Photo src="/photos/t/s/01-a.jpg" caption="" />';
  assert.deepEqual(insertAt('', 0, line), { value: `${line}\n`, caret: line.length });
  assert.deepEqual(insertAt('First.', 6, line), { value: `First.\n\n${line}\n`, caret: 8 + line.length });
  assert.deepEqual(insertAt('First.\n\nSecond.', 6, line), { value: `First.\n\n${line}\n\nSecond.`, caret: 8 + line.length });
  // Space either side of the cursor is tidied away, so there is exactly one blank line each side.
  assert.deepEqual(insertAt('First.  \n\n\n  Second.', 9, line), { value: `First.\n\n${line}\n\nSecond.`, caret: 8 + line.length });
  assert.deepEqual(insertAt('Second.', 0, line), { value: `${line}\n\nSecond.`, caret: line.length });
  // The cursor lands just after what went in: the next thing typed follows the photo.
  const out = insertAt('First.\n\nSecond.', 6, line);
  assert.equal(out.value.slice(0, out.caret), `First.\n\n${line}`);
});

test('a video goes in where the cursor was, however much is written while it uploads', () => {
  const line = '<Video src="/photos/t/s/01-a.jpg" caption="" />';
  const after = (at: number, ...texts: string[]) => {
    let spot = spotAt(texts[0], at);
    for (const t of texts.slice(1)) spot = followSpot(spot, t);
    return insertAt(spot.text, landing(spot), line).value;
  };
  const text = 'First.\n\nSecond.\n\nThird.';
  const placed = `First.\n\n${line}\n\nSecond.\n\nThird.`;
  assert.equal(after(6, text), placed);
  // Words put in or taken out above it, and below it.
  assert.equal(after(6, text, `Before.\n\n${text}`), `Before.\n\n${placed}`);
  assert.equal(after(15, text, 'Second.\n\nThird.'), `Second.\n\n${line}\n\nThird.`);
  assert.equal(after(6, text, 'First.\n\nSecond.\n\nThird, and more.', 'First.\n\nThird, and more.'), `First.\n\n${line}\n\nThird, and more.`);
  // They carried on with the sentence they were in: it is not cut in two.
  assert.equal(after(6, 'We wen', 'We went', 'We went out.'), `We went out.\n\n${line}\n`);
  assert.equal(after(6, 'We wen', 'We went out.\n\nThen home.'), `We went out.\n\n${line}\n\nThen home.`);
  // A new paragraph begun below it is left below it.
  assert.equal(after(6, 'First.', 'First.\n\nThen'), `First.\n\n${line}\n\nThen`);
  // A cursor put between two sentences is where it goes, as for a photo.
  assert.equal(after(6, 'First. Second.'), `First.\n\n${line}\n\nSecond.`);
  // The words it stood in were deleted: it goes where they were.
  assert.equal(after(9, 'Up.\n\nGone now.\n\nDown.', 'Up.\n\nDown.'), `Up.\n\n${line}\n\nDown.`);
});

test('a video arriving under someone who is typing leaves their sentence, and its last space, alone', () => {
  const line = '<Video src="/photos/t/s/01-a.jpg" caption="" />';
  assert.equal(lineUnder('We went ', 8, line), `We went \n\n${line}\n`);
  assert.equal(lineUnder('We went \n\nThen home.', 8, line), `We went \n\n${line}\n\nThen home.`);
  // The cursor is before what went in, so the next word typed carries the sentence on.
  const out = lineUnder('We went ', 8, line);
  assert.equal(`${out.slice(0, 8)}out.${out.slice(8)}`, `We went out.\n\n${line}\n`);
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
  way: '', origWay: '', wayLabel: (w) => ({ plane: '✈️ Plane', bus: '🚌 Bus' })[w] ?? w,
  draft: false, origDraft: false, photos: [], videosOut: 0,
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

test('photos with no positions say only how many', () => {
  assert.deepEqual(reviewChanges({ ...base, photos: [{ url: 'blob:a', placed: false }] }), [{ label: 'Photos', now: '1 new', thumbs: ['blob:a'] }]);
  // Videos are counted apart, by their stills; and one taken out is said to be deleted, for it is.
  assert.deepEqual(reviewChanges({ ...base, photos: [{ url: 'blob:a', placed: false }, { url: 'blob:v', placed: false, video: true }], videosOut: 0 }), [
    { label: 'Photos', now: '1 new', thumbs: ['blob:a'] }, { label: 'Video', now: '1 new', thumbs: ['blob:v'] },
  ]);
  assert.deepEqual(reviewChanges({ ...base, videosOut: 2 }), [{ label: 'Video', plain: '2 taken out, and deleted from the site' }]);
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
