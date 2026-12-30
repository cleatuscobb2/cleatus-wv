/**
 * Sends a prepared video (prepare.ts) to the site: its still, its clip, and the full video in
 * parts, one after another. Nothing is saved by this. The server holds each file and answers
 * with a receipt for what it checked; the save hands the receipts back.
 *
 * The server's own check runs here first, on the whole of both files, so a video it would
 * refuse is refused before any of it is sent.
 */
import { checkWhole } from '../../mp4.ts';
import {
  MAX_CLIP_BYTES, MAX_FULL_BYTES, MAX_VIDEO_SECS, clock, partsOf, type VideoFirstStaged, type VideoSent, type VideoStaged,
} from '../../video-rules.ts';
import { ADMIN_HEADERS, reasonOf } from '../../ui/api.ts';
import { refusedWords, sendPhoto, type Send } from '../editor/photos.ts';
import type { PreparedVideo } from './prepare.ts';

/** How long to wait before each further try at a file that did not arrive: Wi-Fi that drops for a minute comes back within them. */
export const WAITS = [1000, 3000, 6000, 15_000, 30_000];
/** How long one request may take. A full part on slow hotel Wi-Fi can need two minutes. */
export const LIMIT = 180_000;
/** Requests that ran out of time before the site counts as out of reach: each has already cost LIMIT. */
const MAX_STALLS = 3;

type Wait = (ms: number, signal?: AbortSignal) => Promise<void>;
const pause: Wait = (ms, signal) => new Promise((done) => {
  const timer = setTimeout(done, ms);
  signal?.addEventListener('abort', () => { clearTimeout(timer); done(); }, { once: true });
});

export interface Sending {
  send?: Send;
  wait?: Wait;
  /** Stops it: the request on its way is dropped, and what was asked for rejects. */
  signal?: AbortSignal;
  limit?: number;
}

const isJson = (text: string) => { try { JSON.parse(text); return true; } catch { return false; } };

/**
 * A `fetch` for poor Wi-Fi. A request that never arrived, that ran out of time, that the site was
 * too busy to answer (5xx), or whose good answer was cut off on the way is tried again after a
 * wait: sending a file twice does no harm. A refusal (4xx) is an answer, and is handed straight back.
 */
export function steady({ send = (input, init) => fetch(input, init), wait = pause, signal, limit = LIMIT }: Sending = {}): Send {
  return async (input, init) => {
    let stalls = 0;
    for (let tries = 0; ; tries++) {
      signal?.throwIfAborted();
      const last = tries >= WAITS.length;
      const cut = new AbortController();
      const stop = () => cut.abort();
      signal?.addEventListener('abort', stop);
      const timer = setTimeout(() => { stalls++; stop(); }, limit);
      try {
        const res = await send(input, { ...init, signal: cut.signal });
        // Read here, so an answer that stalls half-way is caught by the time limit too.
        const text = await res.text();
        if (last || (res.ok ? isJson(text) : res.status < 500)) return new Response(text, { status: res.status });
      } catch (e) {
        signal?.throwIfAborted();
        // A TypeError is what fetch itself throws for no connection, and is worded as that (reasonOf).
        if (last || stalls >= MAX_STALLS) throw new TypeError('no answer', { cause: e });
      } finally {
        clearTimeout(timer);
        signal?.removeEventListener('abort', stop);
      }
      await wait(WAITS[tries], signal);
    }
  };
}

/** The site will never take this video as it stands: sending the same files again is no use. */
export class VideoRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VideoRefused';
  }
}

export const RETRY_WORDS = { then: 'then press Try again', or: 'press Try again' };

/** What the server would say no to, said before anything is sent. Throws a VideoRefused with words fit to show. */
export function checkPrepared(v: Pick<PreparedVideo, 'clip' | 'full'>): void {
  let clip;
  let full;
  try {
    clip = checkWhole(v.clip);
    full = checkWhole(v.full);
  } catch (e) {
    throw new VideoRefused(reasonOf(e));
  }
  if (clip.sound || v.clip.length > MAX_CLIP_BYTES) throw new VideoRefused('The short clip for the map didn’t come out right. Try adding the video again.');
  if (full.secs > MAX_VIDEO_SECS + 1) throw new VideoRefused(`This video is ${clock(full.secs)} long. The site takes up to ${clock(MAX_VIDEO_SECS)}.`);
  if (v.full.length > MAX_FULL_BYTES) throw new VideoRefused('This video is too big for the site. Trim it on the phone first.');
}

/** Sends one file of a video, and gives back the site's answer, its receipt in it. */
export async function sendPart<T extends VideoStaged>(kind: 'clip' | 'first' | 'rest', bytes: Uint8Array, send: Send): Promise<T> {
  let res: Response;
  try {
    res = await send(`/api/admin/video?kind=${kind}`, {
      method: 'POST',
      headers: { 'content-type': 'application/octet-stream', ...ADMIN_HEADERS },
      body: new Blob([bytes as Uint8Array<ArrayBuffer>]),
    });
  } catch (e) {
    throw new Error(reasonOf(e));
  }
  const out = await res.json().catch(() => null);
  // 400 is the server's check saying no to the file itself; anything else may go better another time.
  if (res.status === 400 && out?.error) throw new VideoRefused(String(out.error));
  if (!res.ok || typeof out?.receipt !== 'string') throw new Error(String(out?.error || refusedWords(res.status, RETRY_WORDS)));
  return out as T;
}

/** A video the server is holding: its still as a photo is held, the receipts a save sends, and its length. */
export interface SentVideo { token: string; w: number; h: number; secs: number; sound: boolean; sent: VideoSent }

/**
 * Sends the still, the clip, then each part of the full video. `onFile(n, of)` is told which
 * file is on its way, counting from 1. The first failure stops it: nothing more is sent. A VideoRefused is final; after any other failure
 * the same prepared video can be sent again.
 */
export async function sendVideo(
  v: PreparedVideo, onFile: (n: number, of: number) => void = () => {}, sending: Sending = {},
): Promise<SentVideo> {
  checkPrepared(v);
  const surely = steady(sending);
  const cuts = partsOf(v.full.length);
  const of = cuts.length + 2;

  onFile(1, of);
  const still = await sendPhoto(v.poster, surely, RETRY_WORDS);
  onFile(2, of);
  const clip = await sendPart('clip', v.clip, surely);
  const cut = (i: number) => v.full.subarray(cuts[i].start, cuts[i].end);
  onFile(3, of);
  const first = await sendPart<VideoFirstStaged>('first', cut(0), surely);
  const parts = [first.receipt];
  for (let i = 1; i < cuts.length; i++) {
    onFile(i + 3, of);
    parts.push((await sendPart('rest', cut(i), surely)).receipt);
  }
  return { token: still.token, w: still.width, h: still.height, secs: first.secs, sound: first.sound, sent: { clip: clip.receipt, parts } };
}
