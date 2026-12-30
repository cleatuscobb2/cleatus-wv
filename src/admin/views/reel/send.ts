/**
 * Sends one finished cut of a reel to the site, as a video is sent (../video/upload.ts): its still
 * as a photograph, then the video in parts, one after another. Nothing is saved by this. The
 * server holds each file and answers with a receipt; the save hands the receipts back.
 *
 * A cut the server would refuse is refused here first, before any of it is sent.
 */
import { checkWhole } from '../../mp4.ts';
import { SHAPES, type Shape } from '../../reel.ts';
import { ADMIN_HEADERS, reasonOf } from '../../ui/api.ts';
import { MAX_FULL_BYTES, partsOf, type VideoStaged } from '../../video-rules.ts';
import { refusedWords, sendPhoto, type Send } from '../editor/photos.ts';
import { VideoRefused, steady, type Sending } from '../video/upload.ts';
import type { MadeCut } from './make.ts';

/** What a save sends for one cut: the site's receipts for its still and for each part of its video. */
export interface CutSent { still: string; parts: string[] }

const AGAIN = { then: 'then press Try again', or: 'press Try again' };

/** What the server would say no to. Throws a VideoRefused: this cut is no use, and has to be made again. */
export function checkCut(cut: Pick<MadeCut, 'full'>, shape: Shape): void {
  let facts;
  try { facts = checkWhole(cut.full); } catch (e) { throw new VideoRefused(reasonOf(e)); }
  const { w, h } = SHAPES[shape];
  if (facts.sound || facts.w !== w || facts.h !== h) throw new VideoRefused('The reel didn’t come out right. Press Try again to make it again.');
  if (cut.full.length > MAX_FULL_BYTES) throw new VideoRefused('The reel is too big for the site. Take out a shot or two, and try again.');
}

// As upload.ts sends a part: its own `post` is kept to itself, and is a few lines.
async function sendPart(kind: 'first' | 'rest', bytes: Uint8Array, send: Send): Promise<string> {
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
  const out = await res.json().catch(() => null) as (Partial<VideoStaged> & { error?: unknown }) | null;
  // 400 is the server's check saying no to the file itself; anything else may go better another time.
  if (res.status === 400 && out?.error) throw new VideoRefused(String(out.error));
  if (!res.ok || typeof out?.receipt !== 'string') throw new Error(String(out?.error || refusedWords(res.status, AGAIN)));
  return out.receipt;
}

/** How many files a cut goes up as: its still, and its video's parts. */
export const filesOf = (cut: Pick<MadeCut, 'full'>) => partsOf(cut.full.length).length + 1;

/** `onFile(n)` is told of each file as it is in, counting from 1. The first failure stops it. */
export async function sendCut(cut: MadeCut, shape: Shape, onFile: (n: number) => void = () => {}, sending: Sending = {}): Promise<CutSent> {
  checkCut(cut, shape);
  const surely = steady(sending);
  const still = (await sendPhoto(cut.still, surely, AGAIN)).token;
  onFile(1);
  const parts: string[] = [];
  for (const { start, end } of partsOf(cut.full.length)) {
    parts.push(await sendPart(start ? 'rest' : 'first', cut.full.subarray(start, end), surely));
    onFile(parts.length + 1);
  }
  return { still, parts };
}
