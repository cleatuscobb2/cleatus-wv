/**
 * The "Where" field's rules, with no page in them: what happens to a position
 * between someone giving one and the editor being willing to save it.
 *
 * Home never goes on the map. Before a position is used, and before any outside
 * service (the place-name lookup) hears of it, this site's own server is asked
 * (../../position-client.ts). The source says who chose it: the phone's fix and a
 * photo's GPS were chosen by nobody, and must also be in one of the trip's
 * countries. The save checks again. Nothing here may be reordered or skipped:
 * a position reaches `pos` only through `usePosition`, after the server said yes.
 *
 * This is the entry editor's old page script, moved here line for line so the
 * picture editor can use the same rules. The page is reached only through
 * `deps`, so the whole of it runs under `node --test` (where.test.ts).
 * Where.tsx is the field itself.
 */
import { parseLatLng } from '../../../lib/latlng.ts';
import { looksLikePosition, unreadPosition, type Source } from '../../position-client.ts';
import type { PlaceHit } from '../../place-search.ts';

export type { Source, PlaceHit };

export interface Pos { lat: number; lng: number }
/** A place as an entry's file holds it. */
export interface Place { name: string; lat?: number; lng?: number }
/** What a save sends: the place, and where its position came from when it is not the one the file came with. */
export type PlaceSent = Place & { source?: Source };

/** The words that differ between the pages that have this field. */
export interface WhereWords {
  /** After the position, when the place has a name. */
  named: string;
  /** After the position, when it has none. */
  unnamed: string;
  /** A name, and no position. */
  noPosition: string;
  /** The name box was full to the brim with what looked like a position. */
  cutShort: string;
  /** The place search gave no answer. */
  searchFailed: string;
}

/** The entry editor's and the picture editor's own words, as their pages had them. */
export const WHERE_WORDS: { entry: WhereWords; picture: WhereWords } = {
  entry: {
    named: 'on the map',
    unnamed: 'name the place above to keep it',
    noPosition: 'No position yet — find it on the map, or type its latitude and longitude.',
    cutShort: 'That was cut short by this box. Paste it into the latitude and longitude box below.',
    searchFailed: 'The place search didn\'t answer — try again in a moment.',
  },
  picture: {
    named: 'on the map',
    unnamed: 'give the place a name to keep it',
    noPosition: 'Not on the map yet — press Find on map to put it there.',
    cutShort: 'That was cut short by this box. Paste just the two numbers: press and hold the spot in the maps app to see them.',
    searchFailed: 'The place search didn’t answer — try again in a moment.',
  },
};

/** The line under the boxes, and what is offered beside it. */
export interface WhereView {
  /** The position in force, to four places, when the line shows one: "21.0285, 105.8542". */
  at: string | null;
  /** The words: what the position is waiting for, a check under way, or why one was refused. */
  text: string;
  /** The words are a refusal or a failure. */
  bad: boolean;
  /** "remove position" is offered. */
  canClear: boolean;
  /** Where "check it on a map" goes, when there is a position. */
  mapHref: string | null;
}

/** The list under the name box. */
export type Found =
  | { state: 'hidden' }
  | { state: 'searching' }
  | { state: 'none' }
  | { state: 'failed' }
  | { state: 'hits'; hits: PlaceHit[] };

/** The device's own position: `navigator.geolocation`, or anything shaped like it. */
export interface GeoLike {
  getCurrentPosition(
    ok: (g: { coords: { latitude: number; longitude: number } }) => void,
    no: (e: { code: number; PERMISSION_DENIED: number }) => void,
    options: { enableHighAccuracy: boolean; timeout: number; maximumAge: number },
  ): void;
}

/** The page, as these rules see it. */
export interface WhereDeps {
  /** The place-name box. */
  name: { get(): string; set(value: string): void; focus(): void; maxLength(): number };
  /** The latitude and longitude box, on a page that has one. */
  latLng?: { get(): string; set(value: string): void; focused(): boolean };
  /** Asks this site's server whether a position may be used: null for yes, else what to tell the author. */
  refusal(lat: number, lng: number, source: Source, countries?: string[]): Promise<string | null>;
  /** The trip's countries at this moment, as `refusal` takes them. */
  countries(): string[] | undefined;
  /** A place search by name. Throws when it doesn't answer. */
  search(q: string): Promise<PlaceHit[]>;
  /** A short name for what is at a position, or null. Only ever called with a position the server has allowed. */
  nameAt(lat: number, lng: number): Promise<string | null>;
  /** The device's position service, or undefined where the browser has none. */
  geolocation(): GeoLike | undefined;
  /** Draws the line under the boxes. */
  show(view: WhereView): void;
  /** Draws the list under the name box. */
  showFound(found: Found): void;
  /** Something the page waits on, or would save, has changed: the old script's `refresh()`. */
  changed(): void;
  setTimeout?(run: () => void, ms: number): unknown;
  clearTimeout?(id: unknown): void;
}

export interface WhereOptions {
  /** The place the file came with. */
  initial: Place | null;
  words: WhereWords;
  /**
   * True (entries): a name this page filled in by itself follows the position when that moves; a name
   * they typed never does. False (pictures): a name is only ever filled into an empty box.
   */
  nameFollows: boolean;
  /** Pictures: put the cursor back in the name box when a place is picked from the list. */
  focusNameAfterPick?: boolean;
}

export interface WhereController {
  pos(): Pos | null;
  /** How the position in force got here; null while it is the one the file came with. */
  source(): Source | null;
  /** A check, or the phone's own fix, still to come. Saving waits for it. */
  busy(): boolean;
  /** How many name lookups are out. Saving waits for them: what the page shows is what gets saved. */
  naming(): number;
  placeNow(): Place | null;
  placeSent(): PlaceSent | null;
  /** Draws the line again (and the lat/long box, unless they are typing in it). */
  show(): void;
  /** Asks the server, then uses the position. False when it was refused, or overtaken by a newer one. */
  usePosition(lat: number, lng: number, source: Source): Promise<boolean>;
  /** "Find on map", or Enter in the name box. */
  find(): Promise<void>;
  /** A place chosen from the list. */
  pick(hit: PlaceHit): void;
  /** The lat/long box was changed and left. */
  typed(): void;
  /** "Use where I am now". */
  here(): void;
  /** "remove position". */
  drop(): void;
  /** The name box was typed in. */
  nameEdited(): void;
  /** An uploaded photograph knows where it was taken: the first one the server allows places the entry, if nothing else has by then. */
  offerPhotoFix(lat: number, lng: number): void;
}

export const round4 = (x: number) => Math.round(x * 1e4) / 1e4;

const posOf = (p: Place | null): Pos | null => (p?.lat != null && p?.lng != null ? { lat: p.lat, lng: p.lng } : null);

/** The line for a state. Also what the server draws before any script has run. */
export function viewOf(
  s: { pos: Pos | null; note: { text: string; bad: boolean } | null; busy: boolean }, named: boolean, words: WhereWords,
): WhereView {
  return {
    at: !s.note && s.pos ? `${s.pos.lat.toFixed(4)}, ${s.pos.lng.toFixed(4)}` : null,
    text: s.note?.text ?? (s.pos ? (named ? words.named : words.unnamed) : named ? words.noPosition : ''),
    bad: !!s.note?.bad,
    canClear: !(!s.pos && !s.busy),
    mapHref: s.pos ? `https://www.openstreetmap.org/?mlat=${s.pos.lat}&mlon=${s.pos.lng}#map=12/${s.pos.lat}/${s.pos.lng}` : null,
  };
}

/** The view before anything has happened, for the first draw on the server and in the browser alike. */
export const firstView = (initial: Place | null, words: WhereWords): WhereView =>
  viewOf({ pos: posOf(initial), note: null, busy: false }, !!initial?.name.trim(), words);

/** What the lat/long box holds while it shows the position in force. */
export const boxText = (pos: Pos | null) => (pos ? `${pos.lat}, ${pos.lng}` : '');

export function createWhere(deps: WhereDeps, opts: WhereOptions): WhereController {
  const later = deps.setTimeout ?? ((run: () => void, ms: number) => setTimeout(run, ms));
  const never = deps.clearTimeout ?? ((id: unknown) => clearTimeout(id as ReturnType<typeof setTimeout>));
  const words = opts.words;
  const refresh = () => deps.changed();

  let pos: Pos | null = posOf(opts.initial);
  /** How the position in force got here; null while it is the one the file came with. The server checks every other by this. */
  let posSource: Source | null = null;
  const placeNow = (): Place | null => (deps.name.get().trim() ? { name: deps.name.get().trim(), ...(pos ?? {}) } : null);
  /** What a save sends: the place, and where its position came from. */
  const placeSent = (): PlaceSent | null => { const p = placeNow(); return p && pos && posSource ? { ...p, source: posSource } : p; };
  /** Something to say about the position instead of the usual line: a check under way, or why it was refused. */
  let posNote: { text: string; bad: boolean } | null = null;
  /** A check, or the phone's own fix, still to come. Review waits for it. */
  let posBusy = false;
  /** How many name lookups are out. Review waits for them: what it shows is what gets saved. */
  let naming = 0;
  /** Goes up whenever a position is asked for or changed by hand, so the answer to an older question is dropped. */
  let posTurn = 0;
  /** Goes up with every search, and whenever its list is put away, so a late answer never brings an old list back. */
  let findTurn = 0;
  const hideFound = () => { findTurn++; deps.showFound({ state: 'hidden' }); };

  const showPos = () => {
    deps.show(viewOf({ pos, note: posNote, busy: posBusy }, !!deps.name.get().trim(), words));
    // The box shows the position in force — never over what they are typing, nor over text still being checked or just refused.
    if (deps.latLng && !deps.latLng.focused() && !posNote) deps.latLng.set(boxText(pos));
  };
  const setPos = (lat: number, lng: number, source: Source) => {
    pos = { lat: round4(lat), lng: round4(lng) };
    posSource = source;
    posNote = null;
    showPos();
    refresh();
  };
  const posSay = (text: string, bad = true) => { posNote = { text, bad }; showPos(); };
  /** Takes back whatever is still on its way to becoming a position, and anything said about it. */
  const posSettle = () => { posTurn++; posBusy = false; posNote = null; };
  const dropPos = () => { posSettle(); pos = null; posSource = null; showPos(); refresh(); };

  /*
   * Place search: OpenStreetMap's Nominatim, called from this browser only when
   * someone presses Find (their usage policy: occasional, user-initiated). It is
   * sent names only: anything that is or hides a position stays here.
   */
  async function findPlace() {
    const q = deps.name.get().trim();
    if (!q) { deps.name.focus(); return; }
    if (looksLikePosition(q)) {
      // Numbers in the name box are a position, not a name: they get the same check as the lat/long box, and no search.
      hideFound();
      // This box holds 80 characters. Filled to the brim, the end of what was pasted may be missing, and half a number is a wrong pin.
      const cut = deps.name.get().length >= deps.name.maxLength();
      const typed = cut ? null : parseLatLng(q);
      if (!typed) {
        posSettle();
        posSay(cut ? words.cutShort : unreadPosition(q));
        refresh();
        return;
      }
      deps.name.set('');
      deps.latLng?.set(q);
      void usePosition(typed.lat, typed.lng, 'typed');
      return;
    }
    // A fresh search: whatever was said about an earlier try no longer applies.
    if (posNote && !posBusy) { posNote = null; showPos(); }
    const turn = ++findTurn;
    deps.showFound({ state: 'searching' });
    try {
      const hits = await deps.search(q);
      if (turn !== findTurn) return; // a newer search is out, or a place has been picked since
      deps.showFound(hits.length ? { state: 'hits', hits } : { state: 'none' });
    } catch {
      if (turn === findTurn) deps.showFound({ state: 'failed' });
    }
  }
  function pick(h: PlaceHit) {
    hideFound();
    if (opts.focusNameAfterPick) deps.name.focus();
    void usePosition(h.lat, h.lng, 'found');
  }

  /** The name this page filled in by itself. It follows the position when that moves; a name they typed never does. */
  let autoName = '';
  const nameIsOurs = () => !deps.name.get().trim() || (opts.nameFollows && deps.name.get() === autoName);
  /** Only ever called with a position the server has allowed. */
  async function nameFromPosition(lat: number, lng: number) {
    const turn = posTurn;
    naming++;
    refresh();
    try {
      const name = await deps.nameAt(lat, lng);
      if (name && turn === posTurn && nameIsOurs()) {
        deps.name.set(name.slice(0, 80));
        if (opts.nameFollows) autoName = name.slice(0, 80);
        showPos();
      }
    } catch { /* the position alone is still saved */ }
    naming--;
    refresh();
  }

  async function usePosition(lat: number, lng: number, source: Source): Promise<boolean> {
    const turn = ++posTurn;
    posBusy = true;
    posSay('Checking that position…', false);
    refresh();
    let no: string | null;
    // Any failure to get an answer counts as a refusal (position-client.ts says the same of itself).
    try { no = await deps.refusal(lat, lng, source, deps.countries()); }
    catch { no = 'The position couldn’t be checked just now — try again in a moment.'; }
    if (turn !== posTurn) return false; // overtaken by a newer position, or taken back
    posBusy = false;
    if (no) { posSay(no); refresh(); return false; }
    setPos(lat, lng, source);
    if (source !== 'found' && nameIsOurs()) void nameFromPosition(round4(lat), round4(lng));
    return true;
  }

  function typedPosition() {
    if (!deps.latLng) return;
    const raw = deps.latLng.get().trim();
    if (!raw) {
      // Emptied while it showed the position: the position goes with it. Emptied after a refusal, or
      // mid-check: they gave up on what they typed, and the position in force stands.
      if (posNote) { posSettle(); showPos(); refresh(); } else dropPos();
      return;
    }
    const p = parseLatLng(raw);
    if (!p) { posSettle(); posSay(unreadPosition(raw)); refresh(); return; }
    if (pos && round4(p.lat) === pos.lat && round4(p.lng) === pos.lng) { posSettle(); showPos(); refresh(); return; }
    void usePosition(p.lat, p.lng, 'typed');
  }

  function here() {
    const geo = deps.geolocation();
    if (!geo) { posSettle(); posSay('This browser can\'t give its position — type the numbers instead.'); refresh(); return; }
    const turn = ++posTurn;
    posBusy = true;
    posSay('Asking the phone where it is…', false);
    refresh();
    // A permission question left unanswered never calls back at all: don't hold Review for it for ever.
    const giveUp = later(() => {
      if (turn !== posTurn) return;
      posTurn++;
      posBusy = false;
      posSay('The phone didn\'t answer. Try again, or type the numbers.');
      refresh();
    }, 30_000);
    geo.getCurrentPosition(
      // About a kilometre is plenty for "where we are", and it keeps the hotel's door off the map.
      (g) => {
        never(giveUp);
        if (turn === posTurn) void usePosition(Math.round(g.coords.latitude * 100) / 100, Math.round(g.coords.longitude * 100) / 100, 'device');
      },
      (e) => {
        never(giveUp);
        if (turn !== posTurn) return;
        posBusy = false;
        posSay(e.code === e.PERMISSION_DENIED
          ? 'The browser wasn\'t allowed to share its position. Allow it for this site, or type the numbers.'
          : 'The phone couldn\'t find its position — try again outdoors, or type the numbers.');
        refresh();
      },
      { enableHighAccuracy: false, timeout: 15_000, maximumAge: 600_000 },
    );
  }

  /**
   * Positions from uploaded photographs, waiting their turn: the first one the
   * server allows places the entry, if nothing else has by then.
   */
  const photoFixes: Pos[] = [];
  const photoTried = new Set<string>();
  async function tryPhotoFix() {
    while (!pos && !posBusy && photoFixes.length) {
      const fix = photoFixes.shift()!;
      const key = `${fix.lat.toFixed(3)},${fix.lng.toFixed(3)}`;
      if (photoTried.has(key)) continue; // a burst from one spot is asked about once
      photoTried.add(key);
      if (await usePosition(fix.lat, fix.lng, 'photo')) return;
    }
  }

  return {
    pos: () => pos,
    source: () => posSource,
    busy: () => posBusy,
    naming: () => naming,
    placeNow,
    placeSent,
    show: showPos,
    usePosition,
    find: findPlace,
    pick,
    typed: typedPosition,
    here,
    drop: dropPos,
    nameEdited: () => { showPos(); refresh(); },
    offerPhotoFix: (lat, lng) => { photoFixes.push({ lat, lng }); void tryPhotoFix(); },
  };
}
