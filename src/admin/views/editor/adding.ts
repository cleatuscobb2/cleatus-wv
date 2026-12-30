/**
 * Adding photographs and videos to what is being written: every chosen file from "waiting…" to
 * up on the site, one after another, in the order they were taken. The picture editor and the
 * entry editor add the same way; what each does with one that is in is its own business.
 *
 *   const adding = useAdding({ uploads, photo: (p) => …, video: (v) => …, say: setNote, changed: refresh, removed: … });
 *   <PhotoAdder rows={uploads.rows} onFiles={(files) => void adding.add(files)} … />
 *   useLeaveWarning(() => … || adding.unfinished());
 *
 * A photograph is shrunk here first. A video is made again here from its pictures and sound
 * (../video/prepare.ts), one at a time, and a prepared one whose upload fails is kept for "Try
 * again". Nothing is saved by any of this: the server holds the files until the save.
 */
import { useRef } from 'react';
import { prepare, readExif, type PhotoFacts } from '../../photo-client.ts';
import type { PreparedVideo } from '../video/prepare.ts';
import type { SentVideo } from '../video/upload.ts';
import type { Uploads } from './PhotoAdder.tsx';
import { byCapture, isVideoFile, sendPhoto, type RowButton, type StagedPhoto, type UploadRow } from './photos.ts';

export interface AddedPhoto { file: File; facts: PhotoFacts; jpeg: Blob; out: StagedPhoto }
export interface AddedVideo { file: File; still: Blob; soundLost: boolean; out: SentVideo }
/** What a file's row says once it is in, or nothing for the row to go. */
type Row = Partial<Omit<UploadRow, 'id'>> | void;

export interface AddingOptions {
  uploads: Uploads;
  /** A photograph is up: put it where it goes. */
  photo(p: AddedPhoto): Row;
  /** So is a video. */
  video(v: AddedVideo): Row;
  /** How many more there is room for, with `onTheirWay` still coming, and what to say if not all. */
  room?(more: number, onTheirWay: number): { take: number; note: string | null };
  say(note: string): void;
  /** What `uploading()` or `videos()` answers has changed. */
  changed(): void;
  /** "Remove" was pressed on a row, which has gone: the keyboard needs somewhere to go. */
  removed(): void;
}

export interface Adding {
  add(files: File[]): Promise<void>;
  /** Files on their way, which hold back a save. */
  uploading(): number;
  /** How many of those are videos. */
  videos(): number;
  /** Prepared videos whose upload failed, waiting for "Try again". */
  waiting(): number;
  /** Whether leaving now would lose any of those, or a file on its way. */
  unfinished(): boolean;
}

/** The steps a file goes through, passed in so the queue can be tested without a browser. */
export interface Steps {
  prepare(file: File): Promise<Blob>;
  readExif(file: File): Promise<PhotoFacts>;
  sendPhoto(jpeg: Blob): Promise<StagedPhoto>;
  /** What reads, makes and sends video. Loaded only when a video is added: it is big, and most visits add none. */
  video(): Promise<[
    Pick<typeof import('../video/prepare.ts'), 'prepareVideo' | 'VideoError'>, Pick<typeof import('../video/upload.ts'), 'sendVideo' | 'VideoRefused'>,
  ]>;
}
const STEPS: Steps = {
  prepare, readExif, sendPhoto: (jpeg) => sendPhoto(jpeg),
  video: () => Promise.all([import('../video/prepare.ts'), import('../video/upload.ts')]),
};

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

/** A chosen file on its way in, and its row under the button. */
interface Coming {
  file: File;
  row: number;
  video: boolean;
  /** Pressed by "Remove": stops the preparing or the sending. */
  stop: AbortController;
  /** Whether it is in the count of files on their way, which holds back the save. */
  counted: boolean;
}

export function useAdding(options: AddingOptions): Adding {
  const latest = useRef(options);
  latest.current = options;
  const made = useRef<Adding | null>(null);
  return (made.current ??= createAdding(() => latest.current));
}

export function createAdding(o: () => AddingOptions, steps: Steps = STEPS): Adding {
  let uploading = 0;
  let videos = 0;
  /** Videos that are prepared but not sent yet. One whose upload failed waits here for "Try again", or until its row is removed. */
  const kept = new Map<Coming, PreparedVideo>();
  const set: Uploads['set'] = (id, patch) => o().uploads.set(id, patch);

  /** Counts a file as on its way, or no longer so: once each way, whichever of its paths ends first. */
  function count(a: Coming, on: boolean) {
    if (a.counted === on) return;
    a.counted = on;
    uploading += on ? 1 : -1;
    if (a.video) videos += on ? 1 : -1;
    o().changed();
  }
  const removeButton = (a: Coming): RowButton => ({ label: 'Remove', name: `Remove ${a.file.name}`, press: () => dropRow(a) });
  function dropRow(a: Coming) {
    a.stop.abort();
    kept.delete(a);
    o().uploads.remove(a.row);
    count(a, false);
    o().removed();
  }

  /** Makes the site's three files from a video, here, unless that is done already, and sends them. */
  async function addVideo(a: Coming): Promise<Row> {
    const { signal } = a.stop;
    signal.throwIfAborted(); // removed while it waited
    const sleep = stayAwake();
    try {
      let ready = kept.get(a);
      if (!ready) set(a.row, { state: 'preparing video…' });
      const [{ prepareVideo, VideoError }, { sendVideo, VideoRefused }] = await steps.video()
        .catch(() => { throw new Error('couldn’t load what prepares video (check the connection, then reload the page)'); });
      if (!ready) {
        let said = -1;
        try {
          ready = await prepareVideo(a.file, (done) => {
            const now = Math.floor(done * 20) * 5; // in fives: the list is read out as it changes
            if (now > said) { said = now; set(a.row, { state: `preparing video… ${now}%` }); }
          }, signal);
        } catch (e) {
          if (signal.aborted || e instanceof VideoError) throw e;
          console.error(e);
          throw new Error('This video couldn’t be prepared. Try again, or add it from the laptop.');
        }
        signal.throwIfAborted();
        kept.set(a, ready);
      }
      const quiet = ready.soundLost ? ', without its sound' : '';
      try {
        const out = await sendVideo(ready, (n, of) => set(a.row, { state: `uploading… ${n} of ${of}${quiet}` }), { signal });
        signal.throwIfAborted();
        kept.delete(a);
        return o().video({ file: a.file, still: ready.poster, soundLost: ready.soundLost, out });
      } catch (e) {
        if (e instanceof VideoRefused) kept.delete(a); // the same files would only be refused again
        throw e;
      }
    } finally { sleep(); }
  }
  /** One video at a time, even when more are chosen while one is being prepared: two at once is too much for a phone. */
  let turn: Promise<unknown> = Promise.resolve();
  function videoInTurn(a: Coming): Promise<Row> {
    const mine = turn.then(() => addVideo(a));
    turn = mine.catch(() => {});
    return mine;
  }

  async function addPhoto(a: Coming, facts: PhotoFacts): Promise<Row> {
    set(a.row, { state: 'shrinking…', buttons: undefined });
    // The copy that is uploaded: re-encoded here, which drops the photograph's EXIF. Never the file itself.
    const jpeg = await steps.prepare(a.file);
    set(a.row, { state: 'uploading…' });
    const out = await steps.sendPhoto(jpeg);
    return o().photo({ file: a.file, facts, jpeg, out });
  }

  /** Sees one file through: in, or a row that says why not. Never throws, and always takes it out of the count. */
  async function settle(a: Coming, work: () => Promise<Row>) {
    try {
      const done = await work();
      if (done) set(a.row, { buttons: undefined, bad: false, ...done }); else o().uploads.remove(a.row);
    } catch (e) {
      if (a.stop.signal.aborted) return; // removed: its row is gone, and nothing needs saying
      const again: RowButton[] = kept.has(a) ? [{ label: 'Try again', name: `Try again: ${a.file.name}`, press: () => tryAgain(a) }] : [];
      set(a.row, { state: e instanceof Error ? e.message : String(e), bad: true, buttons: [...again, removeButton(a)] });
    } finally {
      count(a, false);
    }
  }
  /** Sends a video that is prepared already. */
  function tryAgain(a: Coming) {
    if (a.counted) return;
    const room = o().room?.(1, uploading);
    if (room && !room.take) { o().say(room.note ?? ''); return; }
    count(a, true);
    set(a.row, { state: 'waiting…', bad: false, buttons: [removeButton(a)] });
    void settle(a, () => videoInTurn(a));
  }

  async function add(files: File[]) {
    const room = o().room?.(files.length, uploading) ?? { take: files.length, note: null };
    if (room.note) o().say(room.note);
    if (!room.take) return;
    const chosen = files.slice(0, room.take);
    uploading += chosen.length;
    videos += chosen.filter(isVideoFile).length;
    o().changed();
    // In the order they were taken, as the laptop importer does; file date when there's no EXIF.
    // Only a photograph is looked into: a video gives neither a position nor a time. A photograph
    // whose details can't be read is still added; if the file itself is no good, its row says so.
    const timed = await byCapture(chosen, async (file) => (isVideoFile(file) ? { taken: null } : steps.readExif(file).catch(() => ({ taken: null }))));
    // Listed at once: whatever comes after a video has a while to wait.
    const lined = timed.map(({ file, facts }) => {
      const a: Coming = { file, row: o().uploads.add(file.name, 'waiting…'), video: isVideoFile(file), stop: new AbortController(), counted: true };
      set(a.row, { buttons: [removeButton(a)] });
      return { a, facts };
    });
    for (const { a, facts } of lined) {
      if (a.stop.signal.aborted) continue; // removed while it waited
      await settle(a, () => (a.video ? videoInTurn(a) : addPhoto(a, facts)));
    }
  }

  return { add, uploading: () => uploading, videos: () => videos, waiting: () => [...kept.keys()].filter((a) => !a.counted).length, unfinished: () => uploading > 0 || kept.size > 0 };
}
