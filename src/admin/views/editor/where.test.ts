// The "Where" field's rules: a position is used only after this site's server has allowed it.
// Every position here is far from the United States (Hanoi, Da Nang, Kyoto).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  boxText, createWhere, firstView, WHERE_WORDS,
  type Found, type GeoLike, type Place, type PlaceHit, type Source, type WhereDeps, type WhereOptions, type WhereView,
} from './where.ts';

const HANOI = { lat: 21.0285, lng: 105.8542 };
const DA_NANG = { lat: 16.0544, lng: 108.2022 };
const KYOTO = { lat: 35.0116, lng: 135.7681 };

interface Check { lat: number; lng: number; source: Source; countries?: string[]; answer(no: string | null): void; fail(): void }
interface Lookup { lat: number; lng: number; answer(name: string | null): void }
interface Timer { run(): void; ms: number; cleared: boolean }

/** A page made of plain values, with every outside answer held until the test gives it. */
function page(opts: Partial<WhereOptions> & { name?: string; noLatLng?: boolean } = {}) {
  const initial: Place | null = opts.initial ?? null;
  const s = {
    name: opts.name ?? initial?.name ?? '',
    ll: boxText(initial?.lat != null && initial.lng != null ? { lat: initial.lat, lng: initial.lng } : null),
    llFocused: false,
    countries: undefined as string[] | undefined,
    geo: undefined as GeoLike | undefined,
    view: null as WhereView | null,
    found: { state: 'hidden' } as Found,
    changed: 0,
    hits: [] as PlaceHit[] | Error,
    /** Set to a list to hold every search's answer until the test gives it. */
    held: null as null | ((answer: PlaceHit[] | Error) => void)[],
  };
  const log: string[] = [];
  const checks: Check[] = [];
  const lookups: Lookup[] = [];
  const searches: string[] = [];
  const timers: Timer[] = [];
  const deps: WhereDeps = {
    name: { get: () => s.name, set: (v) => { s.name = v; }, focus: () => { log.push('focus name'); }, maxLength: () => 80 },
    latLng: opts.noLatLng ? undefined : { get: () => s.ll, set: (v) => { s.ll = v; }, focused: () => s.llFocused },
    refusal: (lat, lng, source, countries) => new Promise((ok, no) => {
      log.push(`check ${source}`);
      checks.push({ lat, lng, source, countries, answer: ok, fail: () => no(new Error('offline')) });
    }),
    countries: () => s.countries,
    search: async (q) => {
      searches.push(q);
      if (s.held) return new Promise<PlaceHit[]>((ok, no) => { s.held!.push((a) => (a instanceof Error ? no(a) : ok(a))); });
      if (s.hits instanceof Error) throw s.hits;
      return s.hits;
    },
    nameAt: (lat, lng) => new Promise((ok) => { log.push('name'); lookups.push({ lat, lng, answer: ok }); }),
    geolocation: () => s.geo,
    show: (v) => { s.view = v; },
    showFound: (f) => { s.found = f; },
    changed: () => { s.changed++; },
    setTimeout: (run, ms) => { timers.push({ run, ms, cleared: false }); return timers.length - 1; },
    clearTimeout: (id) => { timers[id as number].cleared = true; },
  };
  const where = createWhere(deps, {
    initial, words: opts.words ?? WHERE_WORDS.entry, nameFollows: opts.nameFollows ?? true, focusNameAfterPick: opts.focusNameAfterPick,
  });
  return { s, where, log, checks, lookups, searches, timers };
}
const settle = () => new Promise<void>((r) => setImmediate(r));

// ---- the safety rule ------------------------------------------------------------------

test('a position is not in force, nor sent, until the server has allowed it', async () => {
  const p = page({ name: 'Hanoi' });
  const used = p.where.usePosition(HANOI.lat, HANOI.lng, 'typed');
  assert.equal(p.where.busy(), true);
  assert.equal(p.where.pos(), null);
  assert.deepEqual(p.where.placeSent(), { name: 'Hanoi' });
  assert.deepEqual(p.s.view, { at: null, text: 'Checking that position…', bad: false, canClear: true, mapHref: null });
  assert.equal(p.checks.length, 1);
  assert.deepEqual([p.checks[0].lat, p.checks[0].lng, p.checks[0].source], [HANOI.lat, HANOI.lng, 'typed']);

  p.checks[0].answer(null);
  assert.equal(await used, true);
  assert.equal(p.where.busy(), false);
  assert.deepEqual(p.where.pos(), HANOI);
  assert.equal(p.where.source(), 'typed');
  assert.deepEqual(p.where.placeSent(), { name: 'Hanoi', ...HANOI, source: 'typed' });
  assert.deepEqual(p.where.placeNow(), { name: 'Hanoi', ...HANOI });
  assert.equal(p.s.view?.at, '21.0285, 105.8542');
  assert.equal(p.s.view?.text, 'on the map');
  assert.equal(p.s.ll, '21.0285, 105.8542');
});

test('a refused position is never kept, the refusal is said, and no outside service hears of it', async () => {
  const p = page({ name: 'Somewhere' });
  const used = p.where.usePosition(DA_NANG.lat, DA_NANG.lng, 'device');
  p.checks[0].answer('That position can’t be used.');
  assert.equal(await used, false);
  await settle();
  assert.equal(p.where.pos(), null);
  assert.equal(p.where.source(), null);
  assert.equal(p.where.busy(), false);
  assert.deepEqual(p.where.placeSent(), { name: 'Somewhere' });
  assert.deepEqual(p.s.view, { at: null, text: 'That position can’t be used.', bad: true, canClear: false, mapHref: null });
  assert.deepEqual(p.log, ['check device']); // the name lookup was never asked
  assert.equal(p.lookups.length, 0);
});

test('a refusal leaves the position already in force as it was', async () => {
  const p = page({ initial: { name: 'Hanoi', ...HANOI } });
  const used = p.where.usePosition(DA_NANG.lat, DA_NANG.lng, 'typed');
  p.checks[0].answer('no');
  assert.equal(await used, false);
  assert.deepEqual(p.where.pos(), HANOI);
  assert.equal(p.where.source(), null); // still the one the file came with
  assert.deepEqual(p.where.placeSent(), { name: 'Hanoi', ...HANOI });
});

test('a check that cannot be made counts as a refusal', async () => {
  const p = page();
  const used = p.where.usePosition(HANOI.lat, HANOI.lng, 'photo');
  p.checks[0].fail();
  assert.equal(await used, false);
  assert.equal(p.where.pos(), null);
  assert.equal(p.where.busy(), false);
  assert.equal(p.s.view?.bad, true);
  assert.match(p.s.view?.text ?? '', /couldn’t be checked/);
});

test('the name lookup is asked only after the server said yes, and with the rounded position', async () => {
  const p = page();
  const used = p.where.usePosition(21.028512345, 105.854198765, 'typed');
  assert.deepEqual(p.log, ['check typed']);
  p.checks[0].answer(null);
  await used;
  assert.deepEqual(p.log, ['check typed', 'name']);
  assert.deepEqual([p.lookups[0].lat, p.lookups[0].lng], [21.0285, 105.8542]);
  assert.deepEqual(p.where.pos(), { lat: 21.0285, lng: 105.8542 });
});

test('an answer overtaken by a newer position is dropped, even a yes', async () => {
  const p = page();
  const first = p.where.usePosition(HANOI.lat, HANOI.lng, 'typed');
  const second = p.where.usePosition(KYOTO.lat, KYOTO.lng, 'typed');
  p.checks[0].answer(null); // the older question, answered late
  assert.equal(await first, false);
  assert.equal(p.where.pos(), null);
  assert.equal(p.where.busy(), true); // the newer one is still out
  p.checks[1].answer(null);
  assert.equal(await second, true);
  assert.deepEqual(p.where.pos(), KYOTO);
});

test('"remove position" takes back a check still on its way', async () => {
  const p = page();
  const used = p.where.usePosition(HANOI.lat, HANOI.lng, 'typed');
  p.where.drop();
  assert.equal(p.where.busy(), false);
  p.checks[0].answer(null);
  assert.equal(await used, false);
  assert.equal(p.where.pos(), null);
  assert.equal(p.s.view?.text, '');
});

test('the trip\'s countries are read at the moment of the check and passed to the server', async () => {
  const p = page();
  p.s.countries = ['VN'];
  void p.where.usePosition(HANOI.lat, HANOI.lng, 'photo');
  p.s.countries = ['JP'];
  void p.where.usePosition(KYOTO.lat, KYOTO.lng, 'photo');
  assert.deepEqual(p.checks[0].countries, ['VN']);
  assert.deepEqual(p.checks[1].countries, ['JP']);
});

test('everything the page waits on is told to it: a check, a name lookup', async () => {
  const p = page();
  const before = p.s.changed;
  const used = p.where.usePosition(HANOI.lat, HANOI.lng, 'typed');
  assert.ok(p.s.changed > before, 'told when the check began');
  p.checks[0].answer(null);
  await used;
  assert.equal(p.where.naming(), 1);
  const mid = p.s.changed;
  p.lookups[0].answer('Hanoi');
  await settle();
  assert.equal(p.where.naming(), 0);
  assert.ok(p.s.changed > mid, 'told when the name came back');
  assert.equal(p.s.name, 'Hanoi');
});

// ---- the phone's own position ----------------------------------------------------------

function geo(): { like: GeoLike; ok(lat: number, lng: number): void; no(code: number): void; options: unknown } {
  const held: { ok?: (g: { coords: { latitude: number; longitude: number } }) => void; no?: (e: { code: number; PERMISSION_DENIED: number }) => void; options?: unknown } = {};
  return {
    like: { getCurrentPosition: (ok, no, options) => { held.ok = ok; held.no = no; held.options = options; } },
    ok: (latitude, longitude) => held.ok!({ coords: { latitude, longitude } }),
    no: (code) => held.no!({ code, PERMISSION_DENIED: 1 }),
    get options() { return held.options; },
  };
}

test('"Use where I am now" rounds the phone\'s position to about a kilometre before anything sees it', () => {
  const p = page();
  const g = geo();
  p.s.geo = g.like;
  p.where.here();
  assert.equal(p.where.busy(), true);
  assert.equal(p.s.view?.text, 'Asking the phone where it is…');
  assert.deepEqual(g.options, { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 });
  g.ok(21.028511, 105.854167);
  assert.equal(p.checks.length, 1);
  assert.deepEqual([p.checks[0].lat, p.checks[0].lng, p.checks[0].source], [21.03, 105.85, 'device']);
  assert.equal(p.timers[0].cleared, true);
});

test('a phone that never answers is given up on after 30 seconds, and a late answer is then ignored', () => {
  const p = page();
  const g = geo();
  p.s.geo = g.like;
  p.where.here();
  assert.equal(p.timers[0].ms, 30_000);
  p.timers[0].run();
  assert.equal(p.where.busy(), false);
  assert.deepEqual(p.s.view, { at: null, text: 'The phone didn\'t answer. Try again, or type the numbers.', bad: true, canClear: false, mapHref: null });
  g.ok(HANOI.lat, HANOI.lng);
  assert.equal(p.checks.length, 0);
  assert.equal(p.where.pos(), null);
});

test('the watchdog does nothing once the phone has answered or the position was taken back', () => {
  const p = page();
  const g = geo();
  p.s.geo = g.like;
  p.where.here();
  p.where.drop();
  p.timers[0].run();
  assert.equal(p.s.view?.text, '');
  assert.equal(p.where.busy(), false);
});

test('the phone refusing, failing, or having no position service each say what to do', () => {
  const denied = page();
  const g1 = geo();
  denied.s.geo = g1.like;
  denied.where.here();
  g1.no(1);
  assert.equal(denied.where.busy(), false);
  assert.equal(denied.s.view?.text, 'The browser wasn\'t allowed to share its position. Allow it for this site, or type the numbers.');

  const lost = page();
  const g2 = geo();
  lost.s.geo = g2.like;
  lost.where.here();
  g2.no(2);
  assert.equal(lost.s.view?.text, 'The phone couldn\'t find its position — try again outdoors, or type the numbers.');
  assert.equal(lost.s.view?.bad, true);

  const none = page();
  none.where.here();
  assert.equal(none.where.busy(), false);
  assert.equal(none.s.view?.text, 'This browser can\'t give its position — type the numbers instead.');
});

// ---- the latitude and longitude box ------------------------------------------------------

test('typed numbers are checked as "typed"; the same numbers again are not asked about twice', async () => {
  const p = page({ initial: { name: 'Hanoi', ...HANOI } });
  p.s.ll = '21.0285, 105.8542';
  p.where.typed();
  assert.equal(p.checks.length, 0);
  p.s.ll = '16.0544, 108.2022';
  p.where.typed();
  assert.equal(p.checks.length, 1);
  assert.deepEqual([p.checks[0].lat, p.checks[0].lng, p.checks[0].source], [DA_NANG.lat, DA_NANG.lng, 'typed']);
});

test('emptying the box removes the position; emptying it after a refusal keeps the one in force', async () => {
  const gone = page({ initial: { name: 'Hanoi', ...HANOI } });
  gone.s.ll = '';
  gone.where.typed();
  assert.equal(gone.where.pos(), null);
  assert.deepEqual(gone.where.placeSent(), { name: 'Hanoi' });

  const kept = page({ initial: { name: 'Hanoi', ...HANOI } });
  kept.s.ll = 'not a position';
  kept.where.typed();
  assert.equal(kept.s.view?.bad, true);
  assert.match(kept.s.view?.text ?? '', /Couldn’t read that as a position/);
  assert.equal(kept.s.ll, 'not a position'); // what they typed is left for them to mend
  kept.s.ll = '';
  kept.where.typed();
  assert.deepEqual(kept.where.pos(), HANOI);
  assert.equal(kept.s.view?.at, '21.0285, 105.8542');
  assert.equal(kept.s.ll, '21.0285, 105.8542');
});

test('the box is never written over while they are typing in it', async () => {
  const p = page({ initial: { name: 'Hanoi', ...HANOI } });
  p.s.llFocused = true;
  p.s.ll = '16.05';
  p.where.show();
  assert.equal(p.s.ll, '16.05');
  p.s.llFocused = false;
  p.where.show();
  assert.equal(p.s.ll, '21.0285, 105.8542');
});

test('unreadable text takes back a check still under way', async () => {
  const p = page();
  const used = p.where.usePosition(HANOI.lat, HANOI.lng, 'typed');
  p.s.ll = 'https://maps.example/place';
  p.where.typed();
  assert.equal(p.where.busy(), false);
  assert.match(p.s.view?.text ?? '', /That link doesn’t say exactly where/);
  p.checks[0].answer(null);
  assert.equal(await used, false);
  assert.equal(p.where.pos(), null);
});

// ---- the name box, and the place search ----------------------------------------------------

test('numbers in the name box are a position: checked, never sent to the place search', async () => {
  const p = page({ name: '21.0285, 105.8542' });
  await p.where.find();
  assert.deepEqual(p.searches, []);
  assert.equal(p.s.name, '');
  assert.equal(p.s.ll, '21.0285, 105.8542');
  assert.equal(p.checks.length, 1);
  assert.equal(p.checks[0].source, 'typed');
});

test('a position that fills the name box to the brim is not trusted: its end may be missing', async () => {
  const p = page({ name: `https://maps.example/@21.0285,105.8542,${'7'.repeat(80)}`.slice(0, 80) });
  await p.where.find();
  assert.deepEqual(p.searches, []);
  assert.equal(p.checks.length, 0);
  assert.equal(p.s.view?.text, WHERE_WORDS.entry.cutShort);
  assert.equal(p.s.view?.bad, true);

  const pic = page({ name: `https://maps.example/@21.0285,105.8542,${'7'.repeat(80)}`.slice(0, 80), words: WHERE_WORDS.picture, noLatLng: true });
  await pic.where.find();
  assert.equal(pic.s.view?.text, WHERE_WORDS.picture.cutShort);
});

test('an empty name box only gets the cursor', async () => {
  const p = page();
  await p.where.find();
  assert.deepEqual(p.log, ['focus name']);
  assert.deepEqual(p.searches, []);
});

test('a place search lists what it found, and a pick is checked as "found" and not named again', async () => {
  const p = page({ name: 'Hanoi' });
  p.s.hits = [{ name: 'Hanoi', label: 'Hanoi, Vietnam', ...HANOI }];
  await p.where.find();
  assert.deepEqual(p.searches, ['Hanoi']);
  assert.deepEqual(p.s.found, { state: 'hits', hits: [{ name: 'Hanoi', label: 'Hanoi, Vietnam', ...HANOI }] });
  p.where.pick(p.s.hits[0]);
  assert.deepEqual(p.s.found, { state: 'hidden' });
  assert.equal(p.checks[0].source, 'found');
  p.checks[0].answer(null);
  await settle();
  assert.deepEqual(p.where.pos(), HANOI);
  assert.equal(p.lookups.length, 0);
  assert.equal(p.s.name, 'Hanoi'); // the name they searched for stays
  assert.deepEqual(p.log, ['check found']); // and the cursor stays where it was (entries)
});

test('pictures put the cursor back in the name box after a pick', async () => {
  const p = page({ name: 'Hanoi', focusNameAfterPick: true, nameFollows: false, words: WHERE_WORDS.picture, noLatLng: true });
  p.where.pick({ name: 'Hanoi', label: 'Hanoi, Vietnam', ...HANOI });
  assert.deepEqual(p.log, ['focus name', 'check found']);
});

test('a search with nothing found, or no answer, says so; a new search clears an old refusal', async () => {
  const p = page({ name: 'Nowhere at all' });
  await p.where.find();
  assert.deepEqual(p.s.found, { state: 'none' });
  p.s.hits = new Error('down');
  await p.where.find();
  assert.deepEqual(p.s.found, { state: 'failed' });

  const q = page({ name: 'Hanoi' });
  const used = q.where.usePosition(DA_NANG.lat, DA_NANG.lng, 'typed');
  q.checks[0].answer('no');
  await used;
  assert.equal(q.s.view?.bad, true);
  await q.where.find();
  assert.equal(q.s.view?.bad, false);
  assert.equal(q.s.view?.text, WHERE_WORDS.entry.noPosition);
});

test('a search answer that comes after a newer search, a pick or a pasted position never brings its list back', async () => {
  const hit = { name: 'Hanoi', label: 'Hanoi, Vietnam', ...HANOI };
  // Two searches out: only the second one's answer is shown.
  const p = page({ name: 'Hanoi' });
  p.s.held = [];
  void p.where.find();
  void p.where.find();
  p.s.held[0]([]);
  await settle();
  assert.deepEqual(p.s.found, { state: 'searching' });
  p.s.held[1]([hit]);
  await settle();
  assert.deepEqual(p.s.found, { state: 'hits', hits: [hit] });

  // A pick puts the list away for good: the answer to a search still out, or its failure, changes nothing.
  void p.where.find();
  p.where.pick(hit);
  p.s.held[2]([hit]);
  await settle();
  assert.deepEqual(p.s.found, { state: 'hidden' });
  void p.where.find();
  p.where.pick(hit);
  p.s.held[3](new Error('down'));
  await settle();
  assert.deepEqual(p.s.found, { state: 'hidden' });

  // So does a position pasted into the name box while a search is out.
  const q = page({ name: 'Hanoi' });
  q.s.held = [];
  void q.where.find();
  q.s.name = '16.0544, 108.2022';
  void q.where.find();
  q.s.held[0]([hit]);
  await settle();
  assert.deepEqual(q.s.found, { state: 'hidden' });
  assert.deepEqual(q.searches, ['Hanoi']);
});

// ---- naming a position -------------------------------------------------------------------

test('entries: a name the page filled in follows the position; a name they typed never does', async () => {
  const p = page();
  const a = p.where.usePosition(HANOI.lat, HANOI.lng, 'device');
  p.checks[0].answer(null);
  await a;
  p.lookups[0].answer('Hanoi');
  await settle();
  assert.equal(p.s.name, 'Hanoi');

  const b = p.where.usePosition(KYOTO.lat, KYOTO.lng, 'typed');
  p.checks[1].answer(null);
  await b;
  assert.equal(p.lookups.length, 2, 'ours, so it is looked up again');
  p.lookups[1].answer('Kyoto');
  await settle();
  assert.equal(p.s.name, 'Kyoto');

  p.s.name = 'Our guesthouse';
  p.where.nameEdited();
  const c = p.where.usePosition(DA_NANG.lat, DA_NANG.lng, 'typed');
  p.checks[2].answer(null);
  await c;
  assert.equal(p.lookups.length, 2, 'theirs, so it is left alone');
  assert.equal(p.s.name, 'Our guesthouse');
});

test('pictures: only an empty name box is ever filled', async () => {
  const p = page({ nameFollows: false, words: WHERE_WORDS.picture, noLatLng: true });
  const a = p.where.usePosition(HANOI.lat, HANOI.lng, 'photo');
  p.checks[0].answer(null);
  await a;
  p.lookups[0].answer('Hanoi');
  await settle();
  assert.equal(p.s.name, 'Hanoi');
  assert.equal(p.s.view?.text, 'on the map');
  const b = p.where.usePosition(KYOTO.lat, KYOTO.lng, 'typed');
  p.checks[1].answer(null);
  await b;
  assert.equal(p.lookups.length, 1);
  assert.equal(p.s.name, 'Hanoi');
});

test('a name that comes back for a position since replaced, or after they typed one, is dropped', async () => {
  const p = page();
  const a = p.where.usePosition(HANOI.lat, HANOI.lng, 'typed');
  p.checks[0].answer(null);
  await a;
  p.where.drop();
  p.lookups[0].answer('Hanoi');
  await settle();
  assert.equal(p.s.name, '');
  assert.equal(p.where.naming(), 0);

  const q = page();
  const b = q.where.usePosition(HANOI.lat, HANOI.lng, 'typed');
  q.checks[0].answer(null);
  await b;
  q.s.name = 'Old Quarter';
  q.lookups[0].answer('Hanoi');
  await settle();
  assert.equal(q.s.name, 'Old Quarter');
});

test('a long name is cut to what the box holds', async () => {
  const p = page();
  const a = p.where.usePosition(HANOI.lat, HANOI.lng, 'typed');
  p.checks[0].answer(null);
  await a;
  p.lookups[0].answer('x'.repeat(120));
  await settle();
  assert.equal(p.s.name.length, 80);
});

// ---- photographs that know where they were taken ----------------------------------------

test('the first photograph the server allows places the entry; a refused one is passed over', async () => {
  const p = page();
  p.where.offerPhotoFix(DA_NANG.lat, DA_NANG.lng);
  p.where.offerPhotoFix(HANOI.lat, HANOI.lng); // arrives while the first is still being checked
  assert.equal(p.checks.length, 1);
  assert.equal(p.checks[0].source, 'photo');
  p.checks[0].answer('outside this trip’s countries');
  await settle();
  assert.equal(p.checks.length, 2);
  assert.deepEqual([p.checks[1].lat, p.checks[1].lng, p.checks[1].source], [HANOI.lat, HANOI.lng, 'photo']);
  p.checks[1].answer(null);
  await settle();
  assert.deepEqual(p.where.pos(), HANOI);
  assert.equal(p.where.source(), 'photo');
});

test('a burst of photographs from one spot is asked about once', async () => {
  const p = page();
  p.where.offerPhotoFix(21.02841, 105.85421);
  await settle();
  p.checks[0].answer('no');
  await settle();
  p.where.offerPhotoFix(21.02844, 105.85419);
  await settle();
  assert.equal(p.checks.length, 1);
});

test('a photograph never replaces a position already in force, or one being checked', async () => {
  const p = page({ initial: { name: 'Hanoi', ...HANOI } });
  p.where.offerPhotoFix(DA_NANG.lat, DA_NANG.lng);
  await settle();
  assert.equal(p.checks.length, 0);
  assert.deepEqual(p.where.pos(), HANOI);

  const q = page();
  void q.where.usePosition(KYOTO.lat, KYOTO.lng, 'typed');
  q.where.offerPhotoFix(DA_NANG.lat, DA_NANG.lng);
  await settle();
  assert.equal(q.checks.length, 1);
  assert.equal(q.checks[0].source, 'typed');
});

// ---- what is shown and sent ----------------------------------------------------------------

test('the first view is the file\'s own place, the same on the server and in the browser', () => {
  assert.deepEqual(firstView(null, WHERE_WORDS.entry), { at: null, text: '', bad: false, canClear: false, mapHref: null });
  assert.deepEqual(firstView({ name: 'Concordia' }, WHERE_WORDS.entry), {
    at: null, text: 'No position yet — find it on the map, or type its latitude and longitude.', bad: false, canClear: false, mapHref: null,
  });
  assert.deepEqual(firstView({ name: 'Hanoi', ...HANOI }, WHERE_WORDS.entry), {
    at: '21.0285, 105.8542', text: 'on the map', bad: false, canClear: true,
    mapHref: 'https://www.openstreetmap.org/?mlat=21.0285&mlon=105.8542#map=12/21.0285/105.8542',
  });
  assert.equal(firstView({ name: '', ...HANOI }, WHERE_WORDS.picture).text, 'give the place a name to keep it');
  assert.equal(firstView({ name: 'Hanoi' }, WHERE_WORDS.picture).text, 'Not on the map yet — press Find on map to put it there.');
});

test('a position with no name is not a place, and is not sent', async () => {
  const p = page();
  const a = p.where.usePosition(HANOI.lat, HANOI.lng, 'found');
  p.checks[0].answer(null);
  await a;
  assert.equal(p.where.placeNow(), null);
  assert.equal(p.where.placeSent(), null);
  assert.equal(p.s.view?.text, 'name the place above to keep it');
  p.s.name = '  Hanoi ';
  p.where.nameEdited();
  assert.deepEqual(p.where.placeSent(), { name: 'Hanoi', ...HANOI, source: 'found' });
  assert.equal(p.s.view?.text, 'on the map');
});

test('the position the file came with is sent without a source', () => {
  const p = page({ initial: { name: 'Hanoi', ...HANOI } });
  assert.deepEqual(p.where.placeSent(), { name: 'Hanoi', ...HANOI });
  assert.equal(p.where.source(), null);
});
