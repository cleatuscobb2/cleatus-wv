/**
 * /admin/pictures/new    — a new picture.
 * /admin/pictures/<slug> — change one: amend anything, append photos and dated updates. The web
 *                          address is fixed after the first save.
 *
 * What the boxes add up to, what a save sends and what stops one are worked out in
 * picture-form.ts; the checks as you type are picture/checks.ts. The place, the photo uploads,
 * the grammar check, the preview and the bar that saves are the editors' shared parts (./editor).
 *
 * Location privacy. Photographs are re-encoded in the browser (`prepare`, which drops their
 * EXIF) and cleaned again by the server: the upload is always that copy, never the file that was
 * chosen. A photo's own position is read only to offer "Use where this was taken"; it becomes
 * the place only on that click, after this site's server has allowed it, and it is never sent
 * anywhere else. A video is made again from its pictures and sound (./video/prepare.ts), and its
 * position is never read at all. Every other position goes through the same check (./editor/where.ts).
 */
import { useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AdminError, Button, Check, Field, Page, Panel, Pill, Pills, Select, TextArea, TextInput, adminPost, reasonOf } from '../ui/index.ts';
import {
  EditorFoot, FormattingHelp, GrammarAbout, GrammarButton, GrammarList, GrammarStatus, PhotoAdder, Preview, Problems, WHERE_WORDS, Where,
  byCapture, jumpToLine, sendPhoto, useGrammar, useKeptTyping, useLeaveWarning, useUploads, useWhere,
} from './editor/index.ts';
import type { GrammarTarget, PreviewHandle } from './editor/index.ts';
import { isVideoFile, type RowButton } from './editor/photos.ts';
import { prepare, readExif } from '../photo-client.ts';
import type { PhotoFacts } from '../photo-client.ts';
import { nameAt } from '../place-search.ts';
import {
  AUTHORS, FLASH, MAX_UPDATES, STORY_UNCHECKED, TAKEN_NOTE,
  blocker, checkedOf, countriesFor, dayOf, edit, firstSnapshot, flashValue, focusAfter, gpsPhoto, listChanges, offMap, pictureNow, previewBody, readFlash,
  refusedNote, roomFor, saveBody, savedNote, savedSnapshot, slugMessage, snapshot, start, statusText, titleOf, today,
} from './picture-form.ts';
import type { Note, PictureData, Problem } from './picture-form.ts';
import { STORY, createChecks, updateKey, updateOf } from './picture/checks.ts';
import type { Checks } from './picture/checks.ts';
import { PhotoList } from './picture/Photos.tsx';
import type { FocusPlan } from './picture/Photos.tsx';
import { UpdateList } from './picture/Updates.tsx';
import type { PreparedVideo } from './video/prepare.ts';

export interface PictureEditorProps {
  /** The picture as the file has it, and what the server knows about saving it. */
  data: PictureData;
  /** Every tag, in the order its box is drawn. */
  tags: { id: string; label: string; icon: string }[];
  /** Every trip, newest first. */
  trips: { id: string; short: string }[];
  /** How the story looks as the file has it, drawn by the server. */
  preview: string;
  /** Whether the grammar check has Claude to read the words; without it, LanguageTool alone. */
  claude: boolean;
}

/**
 * Keeps the screen on while a video is prepared and sent: a phone that goes to sleep stops both.
 * The browser lets go of the screen whenever the page is hidden, so it is asked again when the
 * page is back. Gives back what lets the phone sleep.
 */
function stayAwake(): () => void {
  let lock: WakeLockSentinel | null = null;
  let over = false;
  const letGo = (held: WakeLockSentinel | null) => { held?.release().catch(() => {}); };
  const ask = async () => {
    if (over || document.visibilityState !== 'visible') return;
    try {
      const got = await navigator.wakeLock.request('screen');
      if (over) letGo(got); else { letGo(lock); lock = got; }
    } catch { /* not in this browser, or not allowed just now: the video goes on without it */ }
  };
  document.addEventListener('visibilitychange', ask);
  void ask();
  return () => { over = true; document.removeEventListener('visibilitychange', ask); letGo(lock); };
}

/** A chosen file on its way into the list, and its row under the button. */
interface Adding {
  file: File;
  row: number;
  video: boolean;
  /** Pressed by "Remove": stops the preparing or the sending. */
  stop: AbortController;
  /** Whether it is in the count of files on their way, which holds back the save. */
  counted: boolean;
}

/** Keeps a box in a list of boxes for as long as it is on the page. */
function hold<K, E>(boxes: Map<K, E>, key: K, box: E | null) {
  if (box) boxes.set(key, box); else boxes.delete(key);
}

export default function PictureEditor({ data, tags, trips, preview, claude }: PictureEditorProps) {
  const { isNew, hosted } = data;
  const tagOrder = useMemo(() => tags.map((t) => t.id), [tags]);
  const [s, dispatch] = useReducer(edit, undefined, () => start(data, tagOrder));
  /** The boxes as the server drew them: what "typed before the script came" is told from. */
  const first = useRef(s).current;
  /** The picture as last saved: what a change is measured against. */
  const [orig, setOrig] = useState(() => firstSnapshot(data, tagOrder));
  const [note, setNote] = useState<Note>({ text: '' });
  /** The old page's `refresh()`: something the foot shows, or a save waits on, has changed outside React's state. */
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  /**
   * What has to be read at the moment it is asked for, not as it was at the last draw: uploads on
   * their way, a save on its way, the file's version (a save here moves it on from the one the
   * page came with), and whether the page is being left for the new picture's own editor.
   */
  const live = useRef({ uploading: 0, videos: 0, saving: false, leaving: false, version: data.version, state: s, dirty: false });
  live.current.state = s;

  const uploads = useUploads();
  const pane = useRef<PreviewHandle>(null);

  // The title, the story, the captions and the updates are the grammar check's boxes. It reads and
  // rewrites them itself, so they are not driven from here: each starts from its saved text and
  // reports what it holds. A fix changes a box and fires `input` on it, which the box hears as typing.
  const titleBox = useRef<HTMLInputElement>(null);
  const bodyBox = useRef<HTMLTextAreaElement>(null);
  const captions = useRef(new Map<number, HTMLInputElement>());
  const updateTexts = useRef(new Map<number, HTMLTextAreaElement>());
  // The rest are read once, when the script arrives, and are otherwise driven from here.
  const slugBox = useRef<HTMLInputElement>(null);
  const dateBox = useRef<HTMLInputElement>(null);
  const tripBox = useRef<HTMLSelectElement>(null);
  const draftBox = useRef<HTMLInputElement>(null);
  const globeBox = useRef<HTMLInputElement>(null);
  const ticks = useRef(new Map<string, HTMLInputElement>());
  const updateDates = useRef(new Map<number, HTMLInputElement>());
  // And these only ever take the keyboard.
  const fileBox = useRef<HTMLInputElement>(null);
  const addUpdateButton = useRef<HTMLButtonElement>(null);

  /*
   * Where. Home never goes on the map: every position (a search result picked, numbers typed into
   * the place box, a photograph's GPS) is put to this site's own server first, and only then used
   * or named. The rules are ./editor/where.ts; the save checks again.
   */
  const where = useWhere({
    initial: data.meta.location,
    words: WHERE_WORDS.picture,
    nameFollows: false,
    focusNameAfterPick: true,
    nameAt,
    countries: () => countriesFor(live.current.state.trip, data.tripCountries),
    onChange: refresh,
  });

  // ---- checking the text, as you type ----------------------------------------------------------
  const checksBox = useRef<Checks | null>(null);
  if (!checksBox.current) {
    checksBox.current = createChecks({
      read(key) {
        const id = updateOf(key);
        if (id != null) {
          const box = updateTexts.current.get(id);
          return box ? { text: box.value } : null;
        }
        return bodyBox.current ? { text: bodyBox.current.value, marks: gr.marks('body') } : null;
      },
      // The entries' check, plus pictures' own rule: no components at all.
      check: async (text, marks) => checkedOf(
        await adminPost<{ problems?: Problem[]; html?: string | null }>('/api/admin/preview', previewBody(text, marks)),
        data.noComponents,
      ),
      done(key, out) {
        const id = updateOf(key);
        if (id != null) { dispatch({ do: 'checked', key: id, problems: out.problems }); return; }
        dispatch({ do: 'checked', key: 'story', problems: out.problems });
        if (out.html != null) { pane.current?.show(out.html); gr.rendered(); }
        pane.current?.stale(out.html == null);
      },
      failed: (key) => dispatch({ do: 'checkFailed', key: updateOf(key) ?? 'story' }),
      changed: refresh,
    });
  }
  const checks = checksBox.current;
  useEffect(() => () => checks.stop(), [checks]);

  // ---- grammar -----------------------------------------------------------------------------------
  // Suggestions only (grammar-ui.ts): a fix changes the box, like typing would.
  const gr = useGrammar({
    targets: () => {
      const now = live.current.state;
      const boxes: GrammarTarget[] = [];
      if (titleBox.current) boxes.push({ id: 'title', label: 'Title', el: titleBox.current });
      if (bodyBox.current) boxes.push({ id: 'body', label: 'Story', el: bodyBox.current, mdx: true });
      let n = 0;
      for (const p of now.photos) {
        const el = captions.current.get(p.key);
        if (el) { n++; boxes.push({ id: `caption-${n}`, label: `Caption ${n}`, el }); }
      }
      n = 0;
      for (const u of now.updates) {
        const el = updateTexts.current.get(u.id);
        if (el) { n++; boxes.push({ id: `update-${n}`, label: `Update ${n}`, el, mdx: true }); }
      }
      return boxes;
    },
    storageKey: isNew ? 'new-picture' : `pictures/${data.slug}`,
    preview: { field: 'body', pane, refresh: () => checks.now(STORY) },
  });

  // ---- what the boxes do ---------------------------------------------------------------------------
  const typedBody = (value: string) => { dispatch({ do: 'body', value }); checks.schedule(STORY); };
  const typedUpdate = (id: number, value: string) => { dispatch({ do: 'updateText', id, value }); checks.schedule(updateKey(id)); };

  // The title over the preview follows the title box.
  const shownTitle = titleOf(s.title) || 'Untitled';
  useEffect(() => { pane.current?.title(shownTitle); }, [shownTitle]);

  // A saved story arrives in its box, and React sets such a box back to its saved text as it takes
  // the page over: this puts back what was typed into it before then (./editor/kept-typing.ts; each
  // saved update does the same for its own box, in ./picture/Updates.tsx). It is the one place the
  // page finds a box by its id, and it comes before the effect below, which reads every box.
  const keptStory = useKeptTyping(bodyBox, 'pe-story');

  // Once, on arrival. Whatever was typed, ticked or chosen before the script came is on screen
  // already, so it is taken as typed: the boxes are the truth, and what differs from the file
  // counts as an unsaved change. Then a new picture gets this browser's own today (the server's
  // may already be tomorrow), and the note about a save just made is picked up.
  useEffect(() => {
    const now = Date.now();
    const title = titleBox.current;
    if (title && title.value !== first.title) dispatch({ do: 'title', value: title.value });
    const slug = slugBox.current;
    if (slug && slug.value !== first.slug) dispatch({ do: 'slug', value: slug.value });
    const date = dateBox.current;
    if (date && date.value !== first.date) dispatch({ do: 'date', value: date.value });
    else if (isNew) dispatch({ do: 'today', value: today(now) });
    for (const a of AUTHORS) {
      const box = ticks.current.get(`author:${a.id}`);
      if (box && box.checked !== first.authors.includes(a.id)) dispatch({ do: 'author', id: a.id, on: box.checked });
    }
    for (const id of first.tagOrder) {
      const box = ticks.current.get(`tag:${id}`);
      if (box && box.checked !== first.tags.includes(id)) dispatch({ do: 'tag', id, on: box.checked });
    }
    const trip = tripBox.current;
    if (trip && trip.value !== first.trip) dispatch({ do: 'trip', value: trip.value });
    const draft = draftBox.current;
    if (draft && draft.checked !== first.draft) dispatch({ do: 'draft', on: draft.checked });
    const globe = globeBox.current;
    if (globe && globe.checked !== first.onGlobe) dispatch({ do: 'onGlobe', on: globe.checked });
    for (const p of first.photos) {
      const box = captions.current.get(p.key);
      if (box && box.value !== p.caption) dispatch({ do: 'caption', key: p.key, value: box.value });
    }
    for (const u of first.updates) {
      const day = updateDates.current.get(u.id);
      if (day && day.value !== u.date) dispatch({ do: 'updateDate', id: u.id, value: day.value });
      const text = updateTexts.current.get(u.id);
      if (text && text.value !== u.text) { dispatch({ do: 'updateText', id: u.id, value: text.value }); checks.schedule(updateKey(u.id)); }
    }
    const body = bodyBox.current;
    if (body && body.value !== first.body) { dispatch({ do: 'body', value: body.value }); checks.schedule(STORY); }
    if (isNew) setOrig(firstSnapshot(data, tagOrder, today(now)));

    // "<ms>|<href>|<arrived>|<note>": a new picture moves to its own editor, even if `astro dev`
    // reloaded the page first; then the note shows there.
    try {
      const flash = readFlash(sessionStorage.getItem(FLASH), now, { isNew, pathname: location.pathname });
      if (flash.do === 'go') { live.current.leaving = true; location.replace(flash.href); }
      else if (flash.do === 'note') { setNote({ text: flash.note }); sessionStorage.setItem(FLASH, flash.keep); }
      else if (flash.do === 'forget') sessionStorage.removeItem(FLASH);
    } catch { /* no session storage: the note is only lost across a reload */ }
    refresh(); // the place box may hold something typed early too
  }, []);

  // ---- photographs ---------------------------------------------------------------------------------
  /** Which button takes the keyboard after a photo is moved or removed; `file` is the chooser, when none are left. */
  const [take, setTake] = useState<FocusPlan | { file: true } | null>(null);
  useEffect(() => { if (take && 'file' in take) fileBox.current?.focus(); }, [take]);

  function movePhoto(act: 'up' | 'down', i: number) {
    const to = act === 'up' ? i - 1 : i + 1;
    if (to < 0 || to >= s.photos.length) return;
    dispatch({ do: 'move', from: i, to });
    setTake({ act: focusAfter(act, to, s.photos.length), index: to });
  }
  /**
   * The browser's own copies the list shows. Each is let go when its photo is taken off; the browser
   * lets go of the rest with the page. (Not in an effect's clean-up: `astro dev` runs those on a page
   * that stays, and the pictures would go blank.)
   */
  const pictures = useRef(new Set<string>());
  function shownFrom(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    pictures.current.add(url);
    return url;
  }

  function removePhoto(i: number) {
    const { url } = s.photos[i];
    if (pictures.current.delete(url)) URL.revokeObjectURL(url);
    dispatch({ do: 'remove', index: i });
    const left = s.photos.length - 1;
    setTake(left > 0 ? { act: 'remove', index: Math.min(i, left - 1) } : { file: true });
  }

  /** Videos that are prepared but not sent yet. One whose upload failed waits here for "Try again", or until its row is removed. */
  const kept = useRef(new Map<Adding, PreparedVideo>());

  /** Counts a file as on its way, or no longer so: once each way, whichever of its paths ends first. */
  function count(a: Adding, on: boolean) {
    if (a.counted === on) return;
    a.counted = on;
    live.current.uploading += on ? 1 : -1;
    if (a.video) live.current.videos += on ? 1 : -1;
    refresh();
  }
  const removeButton = (a: Adding): RowButton => ({ label: 'Remove', name: `Remove ${a.file.name}`, press: () => dropRow(a) });
  function dropRow(a: Adding) {
    a.stop.abort();
    kept.current.delete(a);
    uploads.remove(a.row);
    count(a, false);
    setTake({ file: true });
  }

  /** Makes the site's three files from a video, here, unless that is done already, and sends them. It joins the list as its still. */
  async function addVideo(a: Adding) {
    const { signal } = a.stop;
    signal.throwIfAborted(); // removed while it waited
    const sleep = stayAwake();
    try {
      let made = kept.current.get(a);
      if (!made) uploads.set(a.row, { state: 'preparing video…' });
      // Loaded only now: what reads and makes video is big, and most visits add none.
      const [{ prepareVideo, VideoError }, { sendVideo, VideoRefused }] = await Promise.all([import('./video/prepare.ts'), import('./video/upload.ts')])
        .catch(() => { throw new Error('couldn’t load what prepares video (check the connection, then reload the page)'); });
      if (!made) {
        let said = -1;
        try {
          made = await prepareVideo(a.file, (done) => {
            const now = Math.floor(done * 20) * 5; // in fives: the list is read out as it changes
            if (now > said) { said = now; uploads.set(a.row, { state: `preparing video… ${now}%` }); }
          }, signal);
        } catch (e) {
          if (signal.aborted || e instanceof VideoError) throw e;
          console.error(e);
          throw new Error('This video couldn’t be prepared. Try again, or add it from the laptop.');
        }
        signal.throwIfAborted();
        kept.current.set(a, made);
      }
      const quiet = made.soundLost ? ', without its sound' : '';
      try {
        const out = await sendVideo(made, (n, of) => uploads.set(a.row, { state: `uploading… ${n} of ${of}${quiet}` }), { signal });
        signal.throwIfAborted();
        dispatch({
          do: 'uploadedVideo', file: a.file.name, w: out.w, h: out.h, url: shownFrom(made.poster), token: out.token,
          secs: out.secs, soundLost: made.soundLost, sent: out.sent,
        });
        kept.current.delete(a);
      } catch (e) {
        if (e instanceof VideoRefused) kept.current.delete(a); // the same files would only be refused again
        throw e;
      }
    } finally { sleep(); }
  }
  /** One video at a time, even when more are chosen while one is being prepared: two at once is too much for a phone. */
  const videoTurn = useRef<Promise<unknown>>(Promise.resolve());
  function videoInTurn(a: Adding): Promise<void> {
    const mine = videoTurn.current.then(() => addVideo(a));
    videoTurn.current = mine.catch(() => {});
    return mine;
  }

  async function addPhoto(a: Adding, facts: PhotoFacts) {
    uploads.set(a.row, { state: 'shrinking…', buttons: undefined });
    // The copy that is uploaded: re-encoded here, which drops the photograph's EXIF. Never the file itself.
    const jpeg = await prepare(a.file);
    uploads.set(a.row, { state: 'uploading…' });
    const out = await sendPhoto(jpeg);
    dispatch({
      do: 'uploaded', file: a.file.name, w: out.width, h: out.height, url: shownFrom(jpeg), token: out.token,
      // Where the camera says it was. Kept on the row and nowhere else, for "Use where this was taken".
      ...(facts.lat != null && facts.lng != null ? { gps: { lat: facts.lat, lng: facts.lng } } : {}),
      day: dayOf(facts.taken, Date.now()),
    });
  }

  /** Sees one file through: into the list, or a row that says why not. Never throws, and always takes it out of the count. */
  async function settle(a: Adding, work: () => Promise<void>) {
    try {
      await work();
      uploads.remove(a.row);
    } catch (e) {
      if (a.stop.signal.aborted) return; // removed: its row is gone, and nothing needs saying
      const again: RowButton[] = kept.current.has(a) ? [{ label: 'Try again', name: `Try again: ${a.file.name}`, press: () => tryAgain(a) }] : [];
      uploads.set(a.row, { state: e instanceof Error ? e.message : String(e), bad: true, buttons: [...again, removeButton(a)] });
    } finally {
      count(a, false);
    }
  }
  /** Sends a video that is prepared already. */
  function tryAgain(a: Adding) {
    if (a.counted) return;
    const room = roomFor(1, live.current.state.photos.length, live.current.uploading);
    if (!room.take) { setNote({ text: room.note ?? '' }); return; }
    count(a, true);
    uploads.set(a.row, { state: 'waiting…', bad: false, buttons: [removeButton(a)] });
    void settle(a, () => videoInTurn(a));
  }

  async function addPhotos(files: File[]) {
    const room = roomFor(files.length, live.current.state.photos.length, live.current.uploading);
    if (room.note) setNote({ text: room.note });
    if (!room.take) return;
    const chosen = files.slice(0, room.take);
    live.current.uploading += chosen.length;
    live.current.videos += chosen.filter(isVideoFile).length;
    refresh();
    // In the order they were taken, as the entry editor does; file date when there's no EXIF.
    // Only a photograph is looked into: a video gives neither a position nor a time. A photograph
    // whose details can't be read is still added; if the file itself is no good, its row says so.
    const timed = await byCapture(chosen, async (file) => (isVideoFile(file) ? { taken: null } : readExif(file).catch(() => ({ taken: null }))));
    // Listed at once: whatever comes after a video has a while to wait.
    const lined = timed.map(({ file, facts }) => {
      const a: Adding = { file, row: uploads.add(file.name, 'waiting…'), video: isVideoFile(file), stop: new AbortController(), counted: true };
      uploads.set(a.row, { buttons: [removeButton(a)] });
      return { a, facts };
    });
    for (const { a, facts } of lined) {
      if (a.stop.signal.aborted) continue; // removed while it waited
      await settle(a, () => (a.video ? videoInTurn(a) : addPhoto(a, facts)));
    }
  }

  /** The first listed photo whose camera recorded where it was. Used only when the button is pressed. */
  const offered = gpsPhoto(s.photos)?.gps;
  const [placing, setPlacing] = useState(false);
  async function placeFromPhoto() {
    if (!offered) return;
    setPlacing(true);
    // Asks the server first; a refusal is said under the place box and the position is not used.
    await where.usePosition(offered.lat, offered.lng, 'photo');
    setPlacing(false);
  }

  // ---- updates -------------------------------------------------------------------------------------
  /** The update whose text box takes the keyboard (one just added), or 'add' for the button (one just removed). */
  const [reach, setReach] = useState<{ to: number | 'add' } | null>(null);
  useEffect(() => {
    if (!reach) return;
    if (reach.to === 'add') addUpdateButton.current?.focus();
    else updateTexts.current.get(reach.to)?.focus();
  }, [reach]);

  function addUpdate() {
    if (s.updates.length >= MAX_UPDATES) return;
    dispatch({ do: 'addUpdate', today: today(Date.now()) });
    setReach({ to: s.nextUpdate });
  }
  function removeUpdate(id: number) {
    checks.drop(updateKey(id));
    dispatch({ do: 'removeUpdate', id });
    setReach({ to: 'add' });
  }
  function jumpInUpdate(id: number, line: number) {
    const box = updateTexts.current.get(id);
    if (box) jumpToLine(box, line);
  }

  // ---- where things stand ----------------------------------------------------------------------------
  const place = where.placeNow();
  const picture = pictureNow(s, place);
  const dirty = snapshot(picture) !== orig;
  live.current.dirty = dirty;
  const blocked = blocker(s, { pos: !!where.pos(), name: place?.name ?? '' });
  const { uploading, videos, saving } = live.current;
  const cannotSave = saving || where.busy() || where.naming() > 0 || uploading > 0 || checks.busy() || !!blocked || !dirty;

  // Not while a save is on its way: under `astro dev` the file it writes reloads the page before
  // the answer arrives, and the reload shows what was saved.
  useLeaveWarning(() => !live.current.leaving && !live.current.saving && (live.current.dirty || live.current.uploading > 0 || kept.current.size > 0));

  // ---- save ------------------------------------------------------------------------------------------
  async function save() {
    live.current.saving = true;
    setNote({ text: '' });
    refresh();
    // The picture as the boxes hold it at this moment. Where the position came from goes along
    // (saveBody), so the server knows how strictly to check it.
    const now = pictureNow(s, where.placeNow());
    const sent = saveBody(s, now, where.source(), live.current.version);
    const carried = s.photos.filter((p) => p.token).map((p) => p.name);
    try {
      const out = await adminPost<{ commit?: string | null; versions?: Record<string, string>; href?: string }>('/api/admin/picture', sent);
      const done = savedNote(out.commit, now.draft, hosted, offMap(now));
      // Kept for a moment: under `astro dev` a save can reload the page. Only a new picture still has to move.
      try { sessionStorage.setItem(FLASH, flashValue(Date.now(), String(out.href), !isNew, done)); } catch { /* the note is only lost across a reload */ }
      if (isNew) { live.current.leaving = true; location.href = String(out.href); return; }

      const version = out.versions?.[`src/content/pictures/${data.slug}.mdx`];
      if (version) live.current.version = version;
      dispatch({ do: 'saved', names: carried });
      // What was sent is what's saved; anything typed since is still unsaved.
      setOrig(savedSnapshot(now));
      setNote({ text: done });
    } catch (e) {
      if (e instanceof AdminError && e.status === 422) {
        // Markdown that won't build: each problem goes under its own box, and nothing else is said.
        dispatch({ do: 'refused', problems: Array.isArray(e.body.problems) ? e.body.problems as Problem[] : [] });
      } else if (e instanceof AdminError) {
        const no = refusedNote(e.status, e.code, { isNew, slug: s.slug });
        if (no.taken) dispatch({ do: 'taken', slug: s.slug });
        setNote(no.note);
      } else {
        setNote({ tone: 'error', text: `Nothing was saved: ${reasonOf(e)}` });
      }
    } finally {
      // On the way to a new picture's own page the save stays off: a second press could only be refused.
      if (!live.current.leaving) live.current.saving = false;
      refresh();
    }
  }

  const said = note.open
    ? <span className="ad-bad">{note.text}<a href={`/admin/pictures/${note.open}`}>{TAKEN_NOTE.link}</a>{TAKEN_NOTE.after}</span>
    : note.tone === 'error' ? <span className="ad-bad">{note.text}</span> : note.text;

  return (
    <Page title={isNew ? 'New picture' : 'Edit picture'} back={<a href="/admin/pictures">All pictures</a>}>
      {/* Nothing here is sent by the browser: a form so that a reload starts from the saved picture, not from old typing. */}
      <form className="pe-form" noValidate autoComplete="off" onSubmit={(e) => e.preventDefault()}>
        <Panel id="pe-photos" title="Photos and video">
          {s.photos.length === 0 ? <p className="ad-empty">None yet. The first one is the cover.</p> : null}
          <PhotoList
            photos={s.photos} take={take && !('file' in take) ? take : null}
            holdCaption={(key, box) => hold(captions.current, key, box)}
            onCaption={(key, value) => dispatch({ do: 'caption', key, value })}
            onMove={movePhoto} onRemove={removePhoto}
          />
          <PhotoAdder
            label="Add photos or video" video
            rows={uploads.rows} onFiles={(files) => void addPhotos(files)} inputRef={fileBox}
            help={<>They go at the end, in the order they were taken.{isNew ? null : ' Removing a photo takes it off this picture; its file stays. Removing a video deletes it from the site when you save.'}</>}
          />
        </Panel>

        <Panel as="div">
          <div className="pe-fields">
            <Field label="Title" className="pe-wide">
              <TextInput
                ref={titleBox} className="pe-title" maxLength={200} defaultValue={first.title}
                onInput={(e) => dispatch({ do: 'title', value: e.currentTarget.value })}
              />
            </Field>
            {isNew ? (
              <div className="ad-field">
                <label className="ad-label" htmlFor="pe-slug">Web address</label>
                <span className="pe-slug">
                  <span className="mono">/pictures/</span>
                  <TextInput
                    ref={slugBox} id="pe-slug" maxLength={80} aria-describedby="pe-slugmsg"
                    value={s.slug} onChange={(e) => dispatch({ do: 'slug', value: e.target.value })}
                  />
                </span>
                <span className="pe-slugmsg" id="pe-slugmsg" aria-live="polite">{slugMessage(s)}</span>
              </div>
            ) : (
              <div className="ad-field">
                <span className="ad-label">Web address</span>
                <span className="mono pe-fixed">/pictures/{data.slug}/</span>
              </div>
            )}
            <Field label="Date" className="pe-date">
              <TextInput ref={dateBox} type="date" required value={s.date} onChange={(e) => dispatch({ do: 'date', value: e.target.value })} />
            </Field>
            <div className="pe-wide">
              <Pills legend="Who wrote it">
                {AUTHORS.map((a) => (
                  <Pill
                    key={a.id} label={a.name} name="author" value={a.id} ref={(box) => hold(ticks.current, `author:${a.id}`, box)}
                    checked={s.authors.includes(a.id)} onChange={(e) => dispatch({ do: 'author', id: a.id, on: e.target.checked })}
                  />
                ))}
              </Pills>
            </div>
            <div className="pe-wide">
              <Pills legend="Tags">
                {tags.map((t) => (
                  <Pill
                    key={t.id} label={<><i aria-hidden="true">{t.icon}</i> {t.label}</>} name="tag" value={t.id}
                    ref={(box) => hold(ticks.current, `tag:${t.id}`, box)}
                    checked={s.tags.includes(t.id)} onChange={(e) => dispatch({ do: 'tag', id: t.id, on: e.target.checked })}
                  />
                ))}
              </Pills>
            </div>
          </div>
        </Panel>

        <Panel as="div">
          <div className="pe-extra">
            <Where
              where={where} placeholder="Place — e.g. Lisbon, Philo"
              hint="Optional. Puts the picture on the map — leave it empty for pictures taken at home. Never set a place at home — not even on a draft."
            >
              {offered ? (
                <p className="pe-taken"><Button disabled={placing} onClick={() => void placeFromPhoto()}>Use where this was taken</Button></p>
              ) : null}
            </Where>
            <Field label="Trip">
              <Select ref={tripBox} value={s.trip} onChange={(e) => dispatch({ do: 'trip', value: e.target.value })}>
                <option value="">None</option>
                {trips.map((t) => <option key={t.id} value={t.id}>{t.short}</option>)}
              </Select>
            </Field>
            <Check
              ref={globeBox} className="pe-globe" autoComplete="off"
              label="Always pop up on the globe — other pictures take turns; this one opens every time the map comes round"
              checked={s.onGlobe} onChange={(e) => dispatch({ do: 'onGlobe', on: e.target.checked })}
            />
          </div>
        </Panel>

        <div className="pe-panes">
          <Panel id="pe-src" title="Story" actions={<FormattingHelp />}>
            <TextArea
              ref={bodyBox} id="pe-story" className="pe-body" maxLength={200000} spellCheck aria-labelledby="pe-src-h" aria-describedby="pe-problems"
              placeholder={isNew ? 'Write here. A blank line starts a new paragraph.' : undefined}
              defaultValue={keptStory ?? first.body} onInput={(e) => typedBody(e.currentTarget.value)}
            />
            <Problems
              id="pe-problems" problems={s.storyProblems} failed={s.storyFailed ? STORY_UNCHECKED : null}
              onJump={(line) => { if (bodyBox.current) jumpToLine(bodyBox.current, line); }}
            />
          </Panel>

          <Panel
            id="pe-prev" title="Preview"
            actions={<>
              {!isNew && !data.meta.draft ? <a className="pe-live" href={`/pictures/${data.slug}/`} target="_blank" rel="noopener">Live page</a> : null}
              <GrammarButton grammar={gr} />
            </>}
          >
            <GrammarStatus grammar={gr} />
            <Preview ref={pane} html={preview} title={titleOf(first.title) || 'Untitled'} label="How the story will look (scrollable)" />
            <GrammarList grammar={gr} />
            <GrammarAbout claude={claude}>
              <strong>Check grammar</strong> looks over the title, the story, the captions and the updates, and underlines what it finds in the story here.
              It only suggests: nothing changes unless you tap a fix, and nothing is saved until you publish.
            </GrammarAbout>
          </Panel>
        </div>

        <Panel id="pe-up" title="Updates" note="Dated notes added later, shown under the story, oldest first.">
          <UpdateList
            updates={s.updates}
            holdText={(id, box) => hold(updateTexts.current, id, box)}
            holdDate={(id, box) => hold(updateDates.current, id, box)}
            onDate={(id, value) => dispatch({ do: 'updateDate', id, value })}
            onText={typedUpdate} onRemove={removeUpdate} onJump={jumpInUpdate}
          />
          <Button ref={addUpdateButton} disabled={s.updates.length >= MAX_UPDATES} onClick={addUpdate}>
            Add an update
          </Button>
        </Panel>
      </form>

      <EditorFoot line={statusText(uploading, blocked, dirty, videos, dirty ? listChanges(s, orig) : '')} note={said} noteRole="status">
        <Check
          ref={draftBox} className="pe-draft" autoComplete="off"
          label="Draft — kept off the site, but still saved in the site's public repository"
          checked={s.draft} onChange={(e) => dispatch({ do: 'draft', on: e.target.checked })}
        />
        <Button variant="primary" disabled={cannotSave} onClick={() => void save()}>{hosted ? 'Publish' : 'Save'}</Button>
      </EditorFoot>
    </Page>
  );
}
