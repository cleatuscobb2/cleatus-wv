/**
 * Sends one finished cut of a reel to the site, as a video is sent (../video/upload.ts): its still
 * as a photograph, then the video in parts, one after another. Nothing is saved by this. The
 * server holds each file and answers with a receipt; the save hands the receipts back.
 *
 * A cut the server would refuse is refused here first, before any of it is sent.
 */
import { checkWhole } from '../../mp4.ts';
import { SHAPES, type Shape } from '../../reel.ts';
import { reasonOf } from '../../ui/api.ts';
import { MAX_FULL_BYTES, partsOf } from '../../video-rules.ts';
import { sendPhoto } from '../editor/photos.ts';
import { RETRY_WORDS, VideoRefused, sendPart, steady, type Sending } from '../video/upload.ts';
import type { MadeCut } from './make.ts';

/** What a save sends for one cut: the site's receipts for its still and for each part of its video. */
export interface CutSent { still: string; parts: string[] }

/** What the server would say no to. Throws a VideoRefused: this cut is no use, and has to be made again. */
export function checkCut(cut: Pick<MadeCut, 'full'>, shape: Shape): void {
  let facts;
  try { facts = checkWhole(cut.full); } catch (e) { throw new VideoRefused(reasonOf(e)); }
  const { w, h } = SHAPES[shape];
  if (facts.sound || facts.w !== w || facts.h !== h) throw new VideoRefused('The reel didn’t come out right. Press Try again to make it again.');
  if (cut.full.length > MAX_FULL_BYTES) throw new VideoRefused('The reel is too big for the site. Take out a shot or two, and try again.');
}

/** How many files a cut goes up as: its still, and its video's parts. */
export const filesOf = (cut: Pick<MadeCut, 'full'>) => partsOf(cut.full.length).length + 1;

/** `onFile(n)` is told of each file as it is in, counting from 1. The first failure stops it. */
export async function sendCut(cut: MadeCut, shape: Shape, onFile: (n: number) => void = () => {}, sending: Sending = {}): Promise<CutSent> {
  checkCut(cut, shape);
  const surely = steady(sending);
  const still = (await sendPhoto(cut.still, surely, RETRY_WORDS)).token;
  onFile(1);
  const parts: string[] = [];
  for (const { start, end } of partsOf(cut.full.length)) {
    parts.push((await sendPart(start ? 'rest' : 'first', cut.full.subarray(start, end), surely)).receipt);
    onFile(parts.length + 1);
  }
  return { still, parts };
}
