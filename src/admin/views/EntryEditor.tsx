/**
 * /admin/entry/[trip]/[slug]: edit an entry's title, prose, photos, tags, draft state.
 * /admin/new: write a new one (the same editor, plus trip, date, day, byline and web
 * address). "New trip…" in the trip list starts a trip too, saved with the entry.
 *
 * The text as it is stored (Markdown, plus <Photo>, <Video>, <PullQuote> and <Aside>) in a plain
 * text box, with the page preview beside it, checked as you type. Photographs are shrunk and
 * re-encoded in the browser (which drops their EXIF, GPS included), cleaned again by the
 * server, held until save, and committed in the same commit as the text. A video is made again
 * from its pictures and sound (editor/adding.ts), and stands in the text as its still.
 *
 * Where each thing lives, so it can be held against the old page script line by line:
 *  - the title and the text are uncontrolled boxes, read through refs and listened to natively
 *    (the grammar check writes to them, and a 3,000-word text must not be drawn again per key);
 *  - every other fact of the form is in one object (`useLive`): `now.current` is the truth an
 *    event handler or a late answer reads, `facts` is the same thing for drawing;
 *  - what the page loaded (`orig`, `version`), staged photos, counters and timers are refs;
 *  - the position and everything about it is `where` (editor/where.ts): the home guard's
 *    browser side. Review and save wait for it, and nothing here goes round it;
 *  - `refresh()` is the old script's: it reads the truth and sets the bar's line and whether
 *    Review can be pressed.
 */
import { useEffect, useRef, useState } from 'react';
import {
  AdminError, Button, Check, Dialog, Field, Page, Panel, Pill, Pills, Segmented, Select, TextArea, TextInput, adminPost, reasonOf,
} from '../ui/index.ts';
import { stemOf, type PhotoFacts } from '../photo-client.ts';
import { clock, type VideoSent } from '../video-rules.ts';
import {
  EditorFoot, FormattingHelp, GrammarAbout, GrammarButton, GrammarList, GrammarStatus, PhotoAdder, Preview, Problems, ReviewDialog, Where,
  WHERE_WORDS, addingText, diffBlocks, grammarNudge, jumpToLine, norm, photoSent, townAt,
  useAdding, useGrammar, useKeptTyping, useLeaveWarning, useUploads, useWhere,
  type Change, type DiffBlock, type Place, type PreviewHandle, type Problem, type UploadFact,
} from './editor/index.ts';
import {
  FLASH, NEW_TRIP, PHOTO_SIZES, PICTURE, arrive, conflictNote, flashFor, followSpot, holdAt, keptNote, metersOf, newTripId, newTripProblem, nextNumber,
  photoLine, photosIn, readFlash, resize, retarget, retargetSpot, reviewChanges, savedNote, slugProblem, slugify, titleOf, uniqueSlug, videosTakenOut,
  type Held, type NewTrip, type PhotoSize, type Saved,
} from './entry-logic.ts';
import { PhotoSizes, type ListedPhoto } from './entry/PhotoSizes.tsx';
import { Stops, WayOptions, useStops, type WayChoice } from './entry/Stops.tsx';
import type { Via } from '../../data/ways.ts';

export interface EntryEditorProps {
  /** On the live site a save publishes; on the laptop it is a commit to publish later. */
  hosted: boolean;
  isNew: boolean;
  /** The entry's file and the version it was read at (existing entries). */
  path: string;
  version: string;
  title: string;
  body: string;
  draft: boolean;
  tags: string[];
  bethCried: boolean;
  meters: Record<string, number>;
  location: Place | null;
  /** How they got here from the last place: one of `wayList`, or '' where it isn't said. */
  arrivedBy: string;
  /** The stops on the way, each with a position: `arrivedBy` is then the last leg. */
  via: Via[];
  /** The entry's trip and web address; for a new entry, the trip to start on. */
  trip: string;
  slug: string;
  /** The entry's date (existing), or today's as the server has it (new). */
  date: string;
  day: number | null;
  /** The trip's short name, for the line under the heading (existing entries). */
  tripShort: string;
  /** File names already in this entry's photo folder. */
  existingPhotos: string[];
  /** Every web address already used, by trip (new entries). */
  takenSlugs: Record<string, string[]>;
  trips: { id: string; short: string; countries: string[] }[];
  /** Country codes and names, by name: for a new trip. */
  countries: [string, string][];
  tagList: { id: string; label: string; icon: string }[];
  meterList: { id: string; label: string; icon: string }[];
  meterLevels: string[];
  wayList: WayChoice[];
  /** The first preview, rendered on the server. */
  firstHtml: string;
  /** Whether Claude reads the grammar check's words (else LanguageTool only). */
  claude: boolean;
}

/** The form's facts that are not typed text. The last seven are a new entry's. */
interface Facts {
  /** The ticked tags. Read in the tag list's order (`tagsNow`). */
  tags: string[];
  cried: boolean;
  draft: boolean;
  /** Each "How it felt" box: '' for not rated, else '0' to '3'. */
  feel: Record<string, string>;
  /** How they got here: '' for not said. */
  way: string;
  trip: string;
  date: string;
  day: string;
  by: string;
  slug: string;
  /** They have typed a web address of their own, so it no longer follows the title. */
  slugTouched: boolean;
  newTrip: NewTrip | null;
}

/** The text box's id: the one thing on the page found that way, and only by `useKeptTyping`. */
const BODY_BOX = 'ee-body';

/** State that can be read the moment it is set: `now.current` for handlers and late answers, the first value for drawing. */
function useLive<T extends object>(first: () => T) {
  const [state, setState] = useState(first);
  const now = useRef(state);
  const patch = (p: Partial<T>) => {
    now.current = { ...now.current, ...p };
    setState(now.current);
  };
  return [state, now, patch] as const;
}

/** What "Photo sizes" shows of a text: not where each photo stands in it, which changes with every key. */
const listed = (body: string): ListedPhoto[] => photosIn(body).map(({ kind, src, caption, size }) => ({ kind, src, caption, size }));

interface Review { changes: Change[]; diff: DiffBlock[] | null; nudge: { text: string; action: string | null } }

export default function EntryEditor(props: EntryEditorProps) {
  const { hosted, isNew, path, trips, tagList, meterList } = props;

  // ---- the boxes that are typed in ------------------------------------------------------
  const titleRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const pane = useRef<PreviewHandle>(null);
  const titleNow = () => titleOf(titleRef.current?.value ?? props.title);
  const bodyNow = () => bodyRef.current?.value ?? props.body;

  // ---- the form's other facts -----------------------------------------------------------
  const [facts, now, patch] = useLive<Facts>(() => ({
    tags: tagList.filter((t) => props.tags.includes(t.id)).map((t) => t.id),
    cried: props.bethCried,
    draft: props.draft,
    feel: Object.fromEntries(meterList.map((m) => {
      const v = props.meters[m.id];
      return [m.id, Number.isInteger(v) && v >= 0 && v < props.meterLevels.length ? String(v) : ''];
    })),
    way: props.arrivedBy,
    trip: props.trip,
    date: props.date,
    day: '',
    by: 'beth',
    slug: isNew ? uniqueSlug(slugify(titleOf(props.title)), props.takenSlugs[props.trip] ?? []) : props.slug,
    slugTouched: false,
    newTrip: null,
  }));
  // The boxes those facts are drawn in, to be read once as the page starts (see `adoptBoxes`).
  const tagBoxes = useRef<Record<string, HTMLInputElement | null>>({});
  const feelBoxes = useRef<Record<string, HTMLSelectElement | null>>({});
  const wayBox = useRef<HTMLSelectElement>(null);
  const criedBox = useRef<HTMLInputElement>(null);
  const draftBox = useRef<HTMLInputElement>(null);
  const tripBox = useRef<HTMLSelectElement>(null);
  const dateBox = useRef<HTMLInputElement>(null);
  const dayBox = useRef<HTMLInputElement>(null);
  const byBox = useRef<HTMLSelectElement>(null);
  const slugBox = useRef<HTMLInputElement>(null);

  // ---- what the page loaded, and what has built up since -----------------------------------
  const orig = useRef({
    title: props.title, body: props.body, draft: props.draft, tags: props.tags, bethCried: props.bethCried,
    meters: props.meters, location: props.location, via: props.via, arrivedBy: props.arrivedBy,
  });
  const version = useRef(props.version);
  const existingPhotos = useRef([...props.existingPhotos]);
  const takenSlugs = useRef<Record<string, string[]>>({ ...props.takenSlugs });
  const tripCountries = useRef<Record<string, string[]>>(Object.fromEntries(trips.map((t) => [t.id, t.countries])));
  /**
   * Photographs uploaded but not yet saved, by their final src. Position too, when the camera recorded one: it goes to
   * _coords.json, not the file. A video is here as its still, with the server's receipts for the rest of it.
   */
  const staged = useRef(new Map<string, { token: string; url: string; facts: PhotoFacts; video?: VideoSent }>());
  /** The browser's own copy of every photo added here, by src. Kept after the save, as the site takes a minute to have the file. */
  const copies = useRef(new Map<string, string>());
  const problems = useRef<Problem[]>([]);
  const pending = useRef(0);
  /** Where in the text each photo and video on its way will go. */
  const places = useRef(new Map<File, Held>());
  const leaving = useRef(false);
  const committing = useRef(false);
  const timer = useRef(0);
  const seq = useRef(0);

  // ---- what is drawn --------------------------------------------------------------------
  const [foot, setFoot] = useState({ line: 'No unsaved changes', disabled: true });
  const [shown, setShown] = useState<{ problems: Problem[]; failed: boolean }>({ problems: [], failed: false });
  const [note, setNote] = useState('');
  const [review, setReview] = useState<Review | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const reviewIsOpen = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [tripOpen, setTripOpen] = useState(false);
  const uploads = useUploads();
  const fileBox = useRef<HTMLInputElement>(null);
  const adding = useAdding({
    uploads,
    photo({ file, facts: photo, jpeg, out }) {
      const url = placeIn(file, 'Photo', jpeg, { token: out.token, facts: photo });
      // The first photo that knows where it was taken places the entry, if nothing has yet.
      // A photograph's position is used only once it has passed the same check as the phone's own.
      if (photo.lat != null && photo.lng != null) where.offerPhotoFix(photo.lat, photo.lng);
      return addedRow(url, [{ measure: `${Math.round(out.bytes / 1024)} KB` }, ...(photo.lat != null ? ['position saved for the map'] : [])]);
    },
    // A video never says where it was: nothing of the kind is read from one.
    video({ file, still, soundLost, out }) {
      const url = placeIn(file, 'Video', still, { token: out.token, facts: { taken: null }, video: out.sent });
      return addedRow(url, [{ measure: clock(out.secs) }, ...(soundLost ? ['without its sound'] : [])]);
    },
    say: setNote,
    changed: () => { if (!adding.unfinished()) places.current.clear(); refresh(); },
    removed: () => fileBox.current?.focus(),
  });
  const [textPhotos, setTextPhotos] = useState(() => listed(props.body));
  const [newSize, setNewSize] = useState<PhotoSize>('full');

  // ---- where this entry lives (new entries: from trip + web address) ---------------------
  const tripNow = () => (isNew ? now.current.trip : props.trip);
  const slugNow = () => (isNew ? now.current.slug : props.slug);
  const prefix = () => `/photos/${tripNow()}/${slugNow()}/`;
  const lastPrefix = useRef('');
  if (!lastPrefix.current) lastPrefix.current = prefix();
  const newTripInUse = () => { const t = now.current.newTrip; return t && tripNow() === t.id ? t : null; };

  // ---- how it felt, and where -------------------------------------------------------------
  const tagsNow = () => tagList.filter((t) => now.current.tags.includes(t.id)).map((t) => t.id);
  const metersNow = () => metersOf(now.current.feel, meterList.map((m) => m.id));
  // The phone's fix and a photo's GPS must be in one of the trip's countries: the new trip's, if the entry is going into one.
  const countriesNow = () => newTripInUse()?.countries ?? tripCountries.current[tripNow()];
  const where = useWhere({
    initial: props.location,
    words: WHERE_WORDS.entry,
    nameFollows: true,
    latLng: true,
    device: true,
    nameAt: townAt,
    countries: () => countriesNow(),
    onChange: () => refresh(),
  });
  const stops = useStops({ initial: props.via, countries: () => countriesNow(), onChange: () => refresh() });
  /** A position being checked, here or at a stop on the way. */
  const placing = () => where.busy() || where.naming() > 0 || stops.busy();

  const feelChanged = () =>
    JSON.stringify(metersNow()) !== JSON.stringify(orig.current.meters) || JSON.stringify(where.placeNow()) !== JSON.stringify(orig.current.location)
    || now.current.way !== orig.current.arrivedBy || JSON.stringify(stops.now()) !== JSON.stringify(orig.current.via) || stops.trouble() != null;
  const tagsChanged = () => tagsNow().join() !== orig.current.tags.join() || now.current.cried !== orig.current.bethCried;
  const stagedInBody = () => { const body = bodyNow(); return [...staged.current.keys()].filter((src) => body.includes(`src="${src}"`)); };
  const dirty = () => (isNew
    ? !!(titleNow() || bodyNow().trim())
    : titleNow() !== orig.current.title || norm(bodyNow()) !== norm(orig.current.body) || now.current.draft !== orig.current.draft
      || tagsChanged() || feelChanged() || stagedInBody().length > 0);
  const slugTrouble = () => (isNew ? slugProblem(slugNow(), takenSlugs.current[tripNow()] ?? []) : null);

  /** Where things stand: the bar's line, and whether Review may be pressed. */
  function standing() {
    const d = dirty();
    const n = problems.current.length;
    const coming = adding.uploading();
    const blocker = n ? `${n} ${n === 1 ? 'problem' : 'problems'} to fix before saving` : coming ? addingText(coming, adding.videos())
      : slugTrouble() ?? (stops.busy() ? null : stops.trouble());
    const line = blocker ?? (where.busy() || stops.busy() ? 'Checking the position…' : where.naming() ? 'Finding the place’s name…' : d ? 'Unsaved changes' : 'No unsaved changes');
    // A position still being checked would be lost, or saved unchecked: Review waits for the answer.
    const disabled = !d || !!blocker || placing() || pending.current > 0
      || !titleNow() || (isNew && !bodyNow().trim());
    return { line, disabled };
  }
  function refresh() {
    const next = standing();
    setFoot((was) => (was.line === next.line && was.disabled === next.disabled ? was : next));
    const inText = listed(bodyNow());
    setTextPhotos((was) => (JSON.stringify(was) === JSON.stringify(inText) ? was : inText));
  }

  function showProblems(list: Problem[]) {
    problems.current = list;
    setShown({ problems: list, failed: false });
  }

  // ---- preview ----------------------------------------------------------------------------
  /** Photos not saved yet aren't on the server: show the browser's own copy. */
  const showStagedPhotos = () => pane.current?.swapImages((src) => copies.current.get(src));

  async function runPreview() {
    const mine = ++seq.current;
    pending.current++;
    refresh();
    try {
      const out = await adminPost<{ problems?: Problem[]; html?: string | null }>('/api/admin/preview', { body: bodyNow(), marks: gr.marks('body') });
      if (mine !== seq.current) return; // a newer check is already on its way
      // Only a list of problems is an answer. A refusal, an answer cut off on the way or a session that has
      // ended says nothing about the text, so the last check stands and the page says it could not check.
      if (!Array.isArray(out.problems)) throw new Error('no answer');
      showProblems(out.problems);
      if (out.html != null) { pane.current?.show(out.html); showStagedPhotos(); gr.rendered(); }
      pane.current?.stale(out.html == null);
    } catch {
      if (mine === seq.current) setShown((was) => ({ ...was, failed: true }));
    } finally {
      pending.current--;
      refresh();
    }
  }
  function schedulePreview() {
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void runPreview(), 450);
    refresh();
  }

  // ---- grammar ----------------------------------------------------------------------------
  // Suggestions only (grammar-ui.ts): a fix changes the box, like typing would.
  const gr = useGrammar({
    targets: () => [
      { id: 'title', label: 'Title', el: titleRef.current! },
      { id: 'body', label: 'Text', el: bodyRef.current!, mdx: true },
    ],
    storageKey: isNew ? 'new-entry' : path,
    preview: { field: 'body', pane, refresh: () => { clearTimeout(timer.current); void runPreview(); } },
  });

  // ---- web address (new entries) -----------------------------------------------------------
  // Photo paths follow the entry; if the address changes, so do they.
  function followPrefix() {
    const next = prefix();
    if (next === lastPrefix.current) return;
    const bodyEl = bodyRef.current;
    if (staged.current.size && bodyEl) {
      movePlaces();
      bodyEl.value = retarget(bodyEl.value, lastPrefix.current, next);
      for (const place of new Set(places.current.values())) {
        place.spot = retargetSpot(place.spot, lastPrefix.current, next);
        place.text = retarget(place.text, lastPrefix.current, next);
      }
      for (const [src, v] of [...staged.current]) {
        staged.current.delete(src);
        staged.current.set(next + src.slice(lastPrefix.current.length), v);
        copies.current.delete(src);
        copies.current.set(next + src.slice(lastPrefix.current.length), v.url);
      }
      schedulePreview();
    }
    lastPrefix.current = next;
  }
  function syncSlug() {
    if (!now.current.slugTouched) {
      const slug = uniqueSlug(slugify(titleNow()), takenSlugs.current[tripNow()] ?? []);
      if (slug !== now.current.slug) patch({ slug });
    }
    followPrefix();
    refresh();
  }

  function pickTrip(el: HTMLSelectElement) {
    const chosen = el.value;
    if (chosen === NEW_TRIP) { el.value = now.current.trip; setTripOpen(true); return; }
    if (chosen === PICTURE) {
      el.value = now.current.trip;
      if (dirty() && !confirm('Leave this entry? What you have written here will not be kept.')) return;
      leaving.current = true;
      location.href = '/admin/pictures/new';
      return;
    }
    patch({ trip: chosen });
    syncSlug();
  }
  function typeSlug(raw: string) {
    patch({ slugTouched: true, slug: raw.toLowerCase().replace(/[^a-z0-9-]/g, '') });
    followPrefix();
    refresh();
  }
  // A new trip, started from the trip list: kept here until Publish, then committed with the entry,
  // so the site never has a trip with nothing in it.
  function takeNewTrip(trip: NewTrip) {
    patch({ newTrip: trip, trip: trip.id });
    takenSlugs.current[trip.id] ??= [];
    setTripOpen(false);
    syncSlug();
  }

  // ---- photographs -------------------------------------------------------------------------
  /** The text has changed: the places chosen for what is still uploading go with it. `cursor` is just after what was typed. */
  function movePlaces(cursor?: number) {
    for (const place of new Set(places.current.values())) place.spot = followSpot(place.spot, bodyNow(), cursor);
  }

  /** Puts a photo's or a video's line in the text, where the cursor was when it was chosen. */
  function insertLine(file: File, line: string) {
    const bodyEl = bodyRef.current;
    if (!bodyEl) return;
    movePlaces();
    const v = bodyEl.value;
    const place = places.current.get(file);
    const active = document.activeElement;
    const box = { text: v, start: bodyEl.selectionStart, end: bodyEl.selectionEnd, focused: active === bodyEl };
    const next = arrive([...new Set(places.current.values())], place, line, box);
    bodyEl.setRangeText(next.put, next.from, next.to);
    bodyEl.setSelectionRange(next.start, next.end);
    // Safari gives a box the keyboard when its cursor is set. Whoever is typing in another box keeps it.
    if (active !== bodyEl && active instanceof HTMLElement && document.activeElement === bodyEl) active.focus();
    schedulePreview();
  }

  /** Another size for the nth photo in the text: its line changes as if it had been typed, and the preview shows it. */
  async function sizePhoto(n: number, size: PhotoSize) {
    const bodyEl = bodyRef.current;
    if (!bodyEl) return;
    const was = bodyEl.value;
    const next = resize(was, n, size);
    if (next === was) return;
    const { start, end } = photosIn(was)[n];
    bodyEl.setRangeText(next.slice(start, end + next.length - was.length), start, end, 'preserve');
    bodyEl.dispatchEvent(new Event('input', { bubbles: true })); // the grammar check moves its marks along
    clearTimeout(timer.current);
    await runPreview();
    const scroller = pane.current?.scroller();
    const drawn = [...(pane.current?.content()?.querySelectorAll<HTMLElement>('.photo') ?? [])].slice(0, n + 1);
    if (!scroller || drawn.length <= n) return;
    // The new preview's pictures have no height until they load, so the ones down to this one come first.
    const loads = drawn.flatMap((figure) => [...figure.querySelectorAll('img')]).map((img) => { img.loading = 'eager'; return img.decode().catch(() => {}); });
    await Promise.race([Promise.all(loads), new Promise((done) => setTimeout(done, 1500))]);
    const box = scroller.getBoundingClientRect();
    const at = drawn[n].getBoundingClientRect();
    if (at.top < box.top || at.bottom > box.bottom) scroller.scrollBy({ top: at.top - box.top - 24 });
  }

  /** Files one that is uploaded under this entry's address, and writes its line. Gives back the browser's own copy. */
  function placeIn(file: File, kind: 'Photo' | 'Video', picture: Blob, what: { token: string; facts: PhotoFacts; video?: VideoSent }): string {
    const n = nextNumber(existingPhotos.current, bodyNow(), [...staged.current.keys()]);
    const src = `${prefix()}${String(n).padStart(2, '0')}-${stemOf(file.name)}.jpg`;
    const url = URL.createObjectURL(picture);
    staged.current.set(src, { ...what, url });
    copies.current.set(src, url);
    insertLine(file, photoLine(src, newSize, kind));
    return url;
  }
  const addedRow = (thumb: string, facts: UploadFact[]) => ({ thumb, state: 'added', facts: ['added', ...facts] });

  function addPhotos(files: File[]) {
    if (slugTrouble()) { setNote('Give the entry a title first — photos and videos are filed under its web address.'); return; }
    const bodyEl = bodyRef.current;
    if (!files.length || !bodyEl) return;
    // The place is chosen now, not when a video is ready minutes later.
    const at = document.activeElement === bodyEl || bodyEl.selectionStart ? bodyEl.selectionEnd : bodyEl.value.length;
    const place = holdAt(bodyEl.value, at);
    for (const file of files) places.current.set(file, place);
    void adding.add(files);
  }

  // ---- review & save ------------------------------------------------------------------------
  const countryName = (code: string) => props.countries.find(([c]) => c === code)?.[1] ?? code;
  const closeReview = () => { reviewIsOpen.current = false; setReviewOpen(false); };

  function openReview() {
    // The button is drawn from the last refresh, and a drawing can be a moment behind. The truth is
    // asked again here, so a position check or a name lookup that has only just begun still holds the review back.
    if (standing().disabled) { refresh(); return; }
    const f = now.current;
    const photos = stagedInBody();
    const tagText = (t: string) => { const tag = tagList.find((x) => x.id === t); return tag ? `${tag.icon} ${tag.label}` : t; };
    const meterText = (m: string) => { const meter = meterList.find((x) => x.id === m); return meter ? `${meter.icon} ${meter.label}` : m; };
    const wayText = (w: string) => { const way = props.wayList.find((x) => x.id === w); return way ? `${way.icon} ${way.label}` : w; };
    const changes = reviewChanges({
      isNew, title: titleNow(), origTitle: orig.current.title, trip: tripNow(), slug: slugNow(),
      newTrip: newTripInUse(), countryName,
      tags: tagsNow(), cried: f.cried, origTags: orig.current.tags, origCried: orig.current.bethCried, tagLabel: tagText,
      meters: metersNow(), origMeters: orig.current.meters, meterOrder: meterList.map((m) => m.id), meterLabel: meterText,
      place: where.placeNow(), origPlace: orig.current.location,
      way: f.way, origWay: orig.current.arrivedBy, via: stops.now(), origVia: orig.current.via, wayLabel: wayText,
      draft: f.draft, origDraft: orig.current.draft,
      photos: photos.map((src) => { const s = staged.current.get(src)!; return { url: s.url, placed: s.facts.lat != null, video: !!s.video }; }),
      videosOut: videosTakenOut(orig.current.body, bodyNow(), prefix()).length,
      videosWaiting: adding.waiting(),
    });
    const diff = norm(bodyNow()) !== norm(orig.current.body) ? diffBlocks(orig.current.body, bodyNow()) : null;
    // A nudge, never a gate: fragments and slang are theirs to keep.
    setReview({ changes, diff, nudge: grammarNudge(gr.state()) });
    setError('');
    reviewIsOpen.current = true;
    setReviewOpen(true);
  }

  function lookAtGrammar() {
    closeReview();
    // Once the review has closed: bring the check into view.
    setTimeout(() => gr.parts.button.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0);
    if (gr.state().checked !== 'fresh') void gr.run();
  }

  /** Why a save failed: in the review while it is open, on the page if they have closed it meanwhile. */
  const fail = (text: string) => { if (reviewIsOpen.current) setError(text); else setNote(text); };

  async function commit() {
    // One save at a time, whatever the button looks like at the moment it is pressed.
    if (committing.current) return;
    committing.current = true;
    setSaving(true);
    setError('');
    try {
      // Nothing can start a position check while the review is open. Were one ever under way, it is not saved round.
      if (placing()) { fail('Nothing was saved: the position is still being checked. Try again in a moment.'); return; }
      const f = now.current;
      const sent = {
        title: titleNow(), body: bodyNow(), draft: f.draft, tags: tagsNow(), bethCried: f.cried,
        meters: metersNow(), location: where.placeNow(), via: stops.now(), arrivedBy: f.way,
      };
      // What the server is told of each position besides: where it came from.
      const placed = { location: where.placeSent(), via: stops.sent() };
      const photos = stagedInBody().map((src) => {
        const { token, facts: photo, video } = staged.current.get(src)!;
        return { ...photoSent(src, token, photo), ...(video ? { video } : {}) };
      });
      let out: Saved;
      try {
        out = isNew
          ? await adminPost<Saved>('/api/admin/new', {
              ...sent, ...placed, photos, trip: tripNow(), slug: slugNow(), date: f.date, day: f.day || null,
              ...(newTripInUse() ? { newTrip: newTripInUse() } : {}),
              authors: f.by === 'both' ? ['andy', 'beth'] : [f.by],
            })
          : await adminPost<Saved>('/api/admin/entry', { path, version: version.current, ...sent, ...placed, photos });
      } catch (e) {
        if (e instanceof AdminError && e.status === 409) { fail(conflictNote(isNew, !!newTripInUse())); return; }
        // The text has problems the page had not caught: show them, and back to the text.
        if (e instanceof AdminError && e.status === 422 && Array.isArray(e.body.problems)) {
          showProblems(e.body.problems as Problem[]);
          closeReview();
          refresh();
          return;
        }
        fail(`Nothing was saved: ${reasonOf(e)}`);
        return;
      }

      const said = savedNote(out, sent.draft, hosted) + keptNote(out);
      if (isNew) {
        // Carry on in the ordinary editor for the entry that now exists.
        const href = typeof out.href === 'string' ? out.href : `/admin/entry/${tripNow()}/${slugNow()}`;
        try { sessionStorage.setItem(FLASH, flashFor(Date.now(), href, said)); } catch { /* private mode: the note is lost, the save is not */ }
        leaving.current = true;
        location.href = href;
        return;
      }
      const v = out.versions?.[path];
      if (v) version.current = v;
      for (const p of photos) existingPhotos.current.push(p.src.split('/').pop()!);
      orig.current = sent;
      for (const p of photos) staged.current.delete(p.src);
      closeReview();
      refresh();
      setNote(said);
    } catch (e) {
      fail(`Nothing was saved: ${reasonOf(e)}`);
    } finally {
      // On the way to the saved entry's own page the button stays off: a second press could only be refused.
      if (!leaving.current) { committing.current = false; setSaving(false); }
    }
  }

  useLeaveWarning(() => !leaving.current && (dirty() || adding.unfinished()));

  // What the native listeners below call: always this render's, though everything in them reads refs.
  const act = useRef({ syncSlug, refresh, schedulePreview, movePlaces });
  act.current = { syncSlug, refresh, schedulePreview, movePlaces };

  // Text typed into the box before the script arrived (or put back by the browser) is kept, and then treated as typed.
  const typedBody = useKeptTyping(bodyRef, BODY_BOX, () => act.current.schedulePreview());

  /**
   * The boxes are the truth as the page starts, as they were for the old page, which read them
   * directly: a browser bringing a tab back puts into them what they held before, and React
   * leaves that showing while its own state still says what the server sent.
   */
  function adoptBoxes() {
    const f = now.current;
    const next: Partial<Facts> = {
      tags: tagList.filter((t) => tagBoxes.current[t.id]?.checked ?? f.tags.includes(t.id)).map((t) => t.id),
      cried: criedBox.current?.checked ?? f.cried,
      draft: draftBox.current?.checked ?? f.draft,
      feel: Object.fromEntries(meterList.map((m) => [m.id, feelBoxes.current[m.id]?.value ?? f.feel[m.id] ?? ''])),
      way: wayBox.current?.value ?? f.way,
    };
    if (isNew) {
      const trip = tripBox.current?.value;
      if (trip && trips.some((t) => t.id === trip)) next.trip = trip;
      // Put back on "New trip…" or "No trip" by the browser, with nothing opened: the list shows the trip in force.
      else if (tripBox.current) tripBox.current.value = f.trip;
      next.date = dateBox.current?.value ?? f.date;
      next.day = dayBox.current?.value ?? f.day;
      const by = byBox.current?.value;
      if (by === 'beth' || by === 'andy' || by === 'both') next.by = by;
    }
    if (JSON.stringify({ ...f, ...next }) !== JSON.stringify(f)) patch(next);
  }

  // ---- once the boxes exist: read them, listen to them, and pick up a note left by a save -------
  useEffect(() => {
    const titleEl = titleRef.current;
    const bodyEl = bodyRef.current;
    if (!titleEl || !bodyEl) return;
    adoptBoxes();
    const onTitle = () => {
      if (isNew) act.current.syncSlug();
      pane.current?.title(titleNow() || 'Untitled');
      act.current.refresh();
    };
    const onBody = () => { act.current.movePlaces(bodyEl.selectionEnd); act.current.schedulePreview(); };
    titleEl.addEventListener('input', onTitle);
    bodyEl.addEventListener('input', onBody);
    pane.current?.title(titleNow() || 'Untitled');
    if (isNew) {
      syncSlug();
      // The web address follows the title until they type one: whatever the browser put back in its box goes.
      if (slugBox.current && slugBox.current.value !== now.current.slug) slugBox.current.value = now.current.slug;
    }

    try {
      const flash = readFlash(sessionStorage.getItem(FLASH), Date.now(), isNew);
      if (flash.kind === 'forward') { leaving.current = true; location.replace(flash.href); }
      else if (flash.kind === 'note') {
        setNote(flash.note);
        // Arrived: stop forwarding, so a fresh "New entry" right after stays put.
        sessionStorage.setItem(FLASH, flash.keep);
      } else {
        sessionStorage.removeItem(FLASH);
      }
    } catch { /* no session storage: nothing to pick up */ }
    refresh();
    return () => {
      titleEl.removeEventListener('input', onTitle);
      bodyEl.removeEventListener('input', onBody);
      clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mounted once; everything it calls reads refs
  }, []);

  // Whatever was just drawn, the bar says where things stand now.
  useEffect(() => { refresh(); });

  const live = `/${props.trip}/${props.slug}/`;
  return (
    <Page
      title={isNew ? 'New entry' : 'Edit entry'}
      back={isNew ? undefined : <a href={`/admin/entries#trip-${props.trip}`}>All entries</a>}
    >
      {isNew ? null : (
        <p className="ee-facts readout">
          <span>{props.tripShort}</span>
          <span className="mono">{props.date}</span>
          {props.day != null ? <span>Day <span className="mono">{props.day}</span></span> : null}
          {!props.draft ? <a href={live} target="_blank" rel="noopener">See it on the site</a> : null}
        </p>
      )}

      <Panel>
        <Field label="Title">
          <TextInput ref={titleRef} className="ee-title" defaultValue={props.title} maxLength={200} />
        </Field>
        {isNew ? (
          <div className="ee-meta">
            <Field label="Trip">
              <Select ref={tripBox} value={facts.trip} onChange={(e) => pickTrip(e.currentTarget)}>
                {facts.newTrip ? <option value={facts.newTrip.id}>{`${facts.newTrip.shortTitle} (new)`}</option> : null}
                {trips.map((t) => <option key={t.id} value={t.id}>{t.short}</option>)}
                <option value={NEW_TRIP}>+ New trip…</option>
                <option value={PICTURE}>No trip — a picture for the map…</option>
              </Select>
            </Field>
            <Field label="Date">
              <TextInput ref={dateBox} type="date" value={facts.date} onChange={(e) => patch({ date: e.currentTarget.value })} />
            </Field>
            <Field label="Trek day" optional>
              <TextInput ref={dayBox} type="number" min={1} max={999} value={facts.day} onChange={(e) => patch({ day: e.currentTarget.value })} />
            </Field>
            <Field label="By">
              <Select ref={byBox} value={facts.by} onChange={(e) => patch({ by: e.currentTarget.value })}>
                <option value="beth">Beth</option>
                <option value="andy">Andy</option>
                <option value="both">Both</option>
              </Select>
            </Field>
            <Field label="Web address" className="ee-meta__slug">
              <span className="ee-slug">
                <span className="ee-slug__prefix">{`/${facts.trip}/`}</span>
                <TextInput ref={slugBox} value={facts.slug} pattern="[a-z0-9\-]+" maxLength={80} onChange={(e) => typeSlug(e.currentTarget.value)} />
              </span>
            </Field>
          </div>
        ) : null}
      </Panel>

      <Panel className="ee-tags">
        <Pills legend="Tags">
          {tagList.map((t) => (
            <Pill
              key={t.id}
              ref={(el) => { tagBoxes.current[t.id] = el; }}
              label={<><i aria-hidden="true">{t.icon}</i> {t.label}</>}
              checked={facts.tags.includes(t.id)}
              onChange={(e) => {
                patch({ tags: e.currentTarget.checked ? [...now.current.tags, t.id] : now.current.tags.filter((x) => x !== t.id) });
                refresh();
              }}
            />
          ))}
          <Pill
            ref={criedBox}
            className="ee-cried"
            label={<><i aria-hidden="true">😢</i> Beth cried</>}
            checked={facts.cried}
            onChange={(e) => { patch({ cried: e.currentTarget.checked }); refresh(); }}
          />
        </Pills>
      </Panel>

      <div className="ad-two">
        <Panel>
          <fieldset className="ad-fieldset">
            <legend className="ad-label">How it felt</legend>
            <div className="ee-feel">
              {meterList.map((m) => (
                <label key={m.id} className="ee-meter">
                  <span><i aria-hidden="true">{m.icon}</i> {m.label}</span>
                  <Select
                    ref={(el) => { feelBoxes.current[m.id] = el; }}
                    value={facts.feel[m.id] ?? ''}
                    onChange={(e) => { patch({ feel: { ...now.current.feel, [m.id]: e.currentTarget.value } }); refresh(); }}
                  >
                    <option value="">not rated</option>
                    {props.meterLevels.map((l, i) => <option key={l} value={String(i)}>{`${i} — ${l}`}</option>)}
                  </Select>
                </label>
              ))}
            </div>
          </fieldset>
        </Panel>

        <Panel>
          <Where
            where={where}
            placeholder="Place — e.g. Concordia, Kyoto"
            mapLink
            hint={<>
              Puts the entry on the trip's map, and on the front page as where we are now. Find the place by name, type or paste its two numbers
              (press and hold a spot in a maps app to see them; a link to a pinned spot works too), or use the phone's own position, which is rounded to
              about a kilometre. Uploading a photo that knows where it was taken fills this in.
            </>}
          />
          <div className="ee-way">
            <Stops stops={stops} wayList={props.wayList} />
            <Field
              label={stops.rows.length ? 'How you got here from the last stop' : 'How you got here'} optional
              hint={stops.rows.length ? 'Each stop is drawn on the trip’s map as a leg of its own, in this order, as long as the entry itself is on the map.'
                : 'From the last place. It draws that leg on the trip’s map. If you had a layover or changed on the way, add a stop first.'}
            >
              <Select ref={wayBox} value={facts.way} onChange={(e) => { patch({ way: e.currentTarget.value }); refresh(); }}>
                <WayOptions wayList={props.wayList} />
              </Select>
            </Field>
          </div>
        </Panel>
      </div>

      <div className="ee-panes">
        <Panel title="Text" id="ee-text" className="ee-pane" actions={<FormattingHelp components />}>
          <TextArea
            ref={bodyRef} id={BODY_BOX} className="ee-body" defaultValue={typedBody ?? props.body} spellCheck
            aria-labelledby="ee-text-h" aria-describedby="ee-problems"
            placeholder={isNew ? 'Write here. A blank line starts a new paragraph.' : undefined}
          />
          <Problems
            id="ee-problems" problems={shown.problems}
            failed={shown.failed ? 'Couldn’t check the text just now — it will try again as you type.' : null}
            onJump={(line) => { if (bodyRef.current) jumpToLine(bodyRef.current, line); }}
          />
          <PhotoAdder
            rows={uploads.rows} onFiles={addPhotos} drop dropTargets={[bodyRef]} inputRef={fileBox}
            help="or drop them here. They go in where the cursor is, in the order they were taken. A video can be up to a minute long."
          >
            <div className="ee-newsize">
              <span>Size for new ones</span>
              <Segmented label="Size for new photos and videos" choices={PHOTO_SIZES} value={newSize} onChange={(size) => setNewSize(size)} />
            </div>
          </PhotoAdder>
          <PhotoSizes photos={textPhotos} urlFor={(src) => copies.current.get(src) ?? src} onSize={(n, size) => void sizePhoto(n, size)} />
        </Panel>

        <Panel
          title="Preview" id="ee-preview" className="ee-pane"
          actions={(
            <span className="gr-tools">
              {!isNew && !props.draft ? <a href={live} target="_blank" rel="noopener">Live page</a> : null}
              <GrammarButton grammar={gr} />
            </span>
          )}
        >
          <GrammarStatus grammar={gr} />
          <Preview ref={pane} html={props.firstHtml} title={props.title || 'Untitled'} label="How the page will look (scrollable)" />
          <GrammarList grammar={gr} />
          <GrammarAbout claude={props.claude}>
            <strong>Check grammar</strong> looks over the title, the text and the photo captions, and underlines what it finds here.
            It only suggests: nothing changes unless you tap a fix, and nothing is saved until you publish.
          </GrammarAbout>
        </Panel>
      </div>

      <EditorFoot line={foot.line} note={note}>
        <Check
          ref={draftBox} label="Draft — not on the site" checked={facts.draft}
          onChange={(e) => { patch({ draft: e.currentTarget.checked }); refresh(); }}
        />
        <Button variant="primary" disabled={foot.disabled} onClick={openReview}>{hosted ? 'Review & publish' : 'Review & save'}</Button>
      </EditorFoot>

      <ReviewDialog
        open={reviewOpen}
        onClose={closeReview}
        changes={review?.changes ?? []}
        diff={review?.diff}
        nudge={review?.nudge}
        onNudge={lookAtGrammar}
        error={error}
        busy={saving}
        commitLabel={hosted ? 'Publish' : 'Save as one commit'}
        onCommit={() => void commit()}
      />

      {isNew ? (
        <NewTripDialog
          open={tripOpen} seed={facts.newTrip} date={facts.date} tripIds={trips.map((t) => t.id)} countries={props.countries}
          onCancel={() => setTripOpen(false)} onUse={takeNewTrip}
        />
      ) : null}
    </Page>
  );
}

/**
 * "New trip": its title, dates and countries. It goes on the site with the entry, in the same
 * commit. Opened again, it shows the trip as it was last given, to change.
 */
function NewTripDialog({ open, seed, date, tripIds, countries, onCancel, onUse }: {
  open: boolean;
  /** The new trip as it stands, when there is one already. */
  seed: NewTrip | null;
  /** The entry's date: where a new trip's start begins. */
  date: string;
  /** Every trip address in use. */
  tripIds: string[];
  countries: [string, string][];
  onCancel(): void;
  onUse(trip: NewTrip): void;
}) {
  const [title, setTitle] = useState('');
  const [short, setShort] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [summary, setSummary] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [problem, setProblem] = useState('');
  const titleBox = useRef<HTMLInputElement>(null);
  const addBox = useRef<HTMLSelectElement>(null);
  const nameOf = (code: string) => countries.find(([c]) => c === code)?.[1] ?? code;

  // Each time it opens: the trip as it was last given, or a fresh form starting on the entry's date.
  useEffect(() => {
    if (!open) return;
    setTitle(seed?.title ?? '');
    setShort(seed && seed.shortTitle !== seed.title ? seed.shortTitle : '');
    setStart(seed?.dateStart ?? date);
    setEnd(seed && seed.dateEnd !== seed.dateStart ? seed.dateEnd : '');
    setSummary(seed?.summary ?? '');
    setChosen([...(seed?.countries ?? [])]);
    setProblem('');
    titleBox.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read as it opens, not as the entry's date changes behind it
  }, [open]);

  function accept() {
    const t = titleOf(title);
    const shortTitle = titleOf(short) || t;
    const wrong = newTripProblem({ title: t, shortTitle, start, end, countries: chosen });
    if (wrong) { setProblem(wrong); return; }
    onUse({
      id: newTripId(title, tripIds), title: t, shortTitle, dateStart: start, dateEnd: end || start,
      countries: [...chosen], summary: titleOf(summary),
    });
  }

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      title="New trip"
      actions={<>
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="primary" onClick={accept}>Use this trip</Button>
      </>}
    >
      <p className="ee-nt__lede">It goes on the site with this entry. Everything here can be changed later under <strong>Trips</strong>.</p>
      <div className="ee-nt">
        <Field label="Title" className="ee-nt__wide">
          <TextInput ref={titleBox} value={title} maxLength={120} placeholder="Torres del Paine 2027" onChange={(e) => setTitle(e.currentTarget.value)} />
        </Field>
        <Field label="Short name" optional="for menus and cards — optional" className="ee-nt__wide">
          <TextInput value={short} maxLength={40} placeholder="Same as the title" onChange={(e) => setShort(e.currentTarget.value)} />
        </Field>
        <Field label="Starts">
          <TextInput type="date" value={start} onChange={(e) => setStart(e.currentTarget.value)} />
        </Field>
        <Field label="Ends" optional>
          <TextInput type="date" value={end} onChange={(e) => setEnd(e.currentTarget.value)} />
        </Field>
        <div className="ad-field ee-nt__wide">
          <span className="ad-label" id="ee-nt-countries">Countries</span>
          <ul className="ee-chips" aria-labelledby="ee-nt-countries">
            {chosen.map((c) => (
              <li key={c}>
                {nameOf(c)}
                <button
                  type="button" aria-label={`Remove ${nameOf(c)}`}
                  onClick={() => { setChosen((was) => was.filter((x) => x !== c)); addBox.current?.focus(); }}
                >×</button>
              </li>
            ))}
          </ul>
          <Select
            ref={addBox} aria-label="Add a country" value=""
            onChange={(e) => { const code = e.currentTarget.value; if (code) setChosen((was) => (was.includes(code) ? was : [...was, code])); }}
          >
            <option value="">Add a country…</option>
            {countries.map(([code, name]) => <option key={code} value={code} disabled={chosen.includes(code)}>{name}</option>)}
          </Select>
        </div>
        <Field label="Summary" optional="optional — two sentences, your words; it can wait" className="ee-nt__wide">
          <TextArea value={summary} maxLength={600} rows={3} onChange={(e) => setSummary(e.currentTarget.value)} />
        </Field>
        <p className="ee-nt__addr ee-nt__wide">Web address <span>{title.trim() ? `/${newTripId(title, tripIds)}/` : '(from the title)'}</span></p>
      </div>
      <p className="dlg-err" role="alert">{problem}</p>
    </Dialog>
  );
}
