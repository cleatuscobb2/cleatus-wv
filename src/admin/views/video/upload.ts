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
import { sendPhoto, type Send } from '../editor/photos.ts';
import type { PreparedVideo } from './prepare.ts';

/** How long to wait before each further try at a file that did not arrive. Three more tries, then it has failed. */
export const WAITS = [1000, 3000, 6000];
const pause = (ms: number) => new Promise<void>((done) => { setTimeout(done, ms); });

/**
 * A `fetch` for poor Wi-Fi: a request that never arrived, or that the site was too busy to
 * answer (5xx), is tried again after a short wait. A refusal (4xx) is an answer, and is handed
 * straight back.
 */
export function steady(send: Send, wait: (ms: number) => Promise<void> = pause): Send {
  return async (input, init) => {
    for (let tries = 0; ; tries++) {
      const last = tries >= WAITS.length;
      try {
        const res = await send(input, init);
        if (res.status < 500 || last) return res;
      } catch (e) {
        if (last) throw e;
      }
      await wait(WAITS[tries]);
    }
  };
}

/** What the server would say no to, said before anything is sent. Throws an Error with words fit to show. */
export function checkPrepared(v: Pick<PreparedVideo, 'clip' | 'full'>): void {
  const clip = checkWhole(v.clip);
  const full = checkWhole(v.full);
  if (clip.sound || v.clip.length > MAX_CLIP_BYTES) throw new Error('The short clip for the map didn’t come out right. Try adding the video again.');
  if (full.secs > MAX_VIDEO_SECS + 1) throw new Error(`This video is ${clock(full.secs)} long. The site takes up to ${clock(MAX_VIDEO_SECS)}.`);
  if (v.full.length > MAX_FULL_BYTES) throw new Error('This video is too big for the site. Trim it on the phone first.');
}

async function post<T extends VideoStaged>(kind: 'clip' | 'first' | 'rest', bytes: Uint8Array, send: Send): Promise<T> {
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
  if (!res.ok) throw new Error(String(out?.error ?? `HTTP ${res.status}`));
  if (typeof out?.receipt !== 'string') throw new Error('the site’s answer was cut off — try adding the video again');
  return out as T;
}

/** A video the server is holding: its still as a photo is held, the receipts a save sends, and its length. */
export interface SentVideo { token: string; w: number; h: number; secs: number; sound: boolean; sent: VideoSent }

/**
 * Sends the still, the clip, then each part of the full video. `onFile(n, of)` is told which
 * file is on its way, counting from 1. The first failure stops it: nothing more is sent.
 */
export async function sendVideo(
  v: PreparedVideo, onFile: (n: number, of: number) => void = () => {}, send: Send = fetch, wait?: (ms: number) => Promise<void>,
): Promise<SentVideo> {
  checkPrepared(v);
  const surely = steady((input, init) => send(input, init), wait);
  const cuts = partsOf(v.full.length);
  const of = cuts.length + 2;

  onFile(1, of);
  const still = await sendPhoto(v.poster, surely);
  onFile(2, of);
  const clip = await post('clip', v.clip, surely);
  const cut = (i: number) => v.full.subarray(cuts[i].start, cuts[i].end);
  onFile(3, of);
  const first = await post<VideoFirstStaged>('first', cut(0), surely);
  const parts = [first.receipt];
  for (let i = 1; i < cuts.length; i++) {
    onFile(i + 3, of);
    parts.push((await post('rest', cut(i), surely)).receipt);
  }
  return { token: still.token, w: still.width, h: still.height, secs: first.secs, sound: first.sound, sent: { clip: clip.receipt, parts } };
}
