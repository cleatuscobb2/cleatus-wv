/**
 * POST /api/admin/video?kind=clip|first|rest — upload one piece of a video (raw bytes as the body).
 *
 * The browser makes a video's files itself (views/video/prepare.ts) and cuts the full one into
 * parts that each fit under Vercel's request limit. Here each piece is checked (mp4.ts): the
 * light clip whole, and the full video by its first part, where everything a file can say about
 * where it was filmed would be. A later part is the middle of a file and says nothing about
 * itself, so all that can be asked of it is that it isn't the start of some other file. Like a
 * photograph each piece is staged, not committed.
 *
 * Nothing is remembered between requests, so each answer carries a signed receipt (receipt.ts)
 * of what was checked, and the save that uses the video hands them all back.
 *
 *   clip   → { token, bytes, receipt }
 *   first  → { token, bytes, receipt, total, w, h, secs, sound }
 *   rest   → { token, bytes, receipt }
 *   400 { error }  a piece the site won't take, with why
 */
import type { APIRoute } from 'astro';
import { getStore } from '../store/index.ts';
import { checkFirst, checkWhole, Mp4Error } from '../mp4.ts';
import { signReceipt } from '../receipt.ts';
import { MAX_CLIP_BYTES, MAX_FULL_BYTES, MAX_VIDEO_SECS, PART_BYTES, type VideoFirstStaged, type VideoStaged } from '../video-rules.ts';
import { guard, json, userOf } from '../guard.ts';
import { HOSTED } from '../mode.ts';
import { countHit } from '../kv.ts';

export const prerender = false;

/** Pieces, not videos: a minute of video is five of them. */
const UPLOADS_PER_HOUR = 300;

const TOO_BIG = 'that video is too large even after shrinking';

/** How files of other kinds begin. */
const BEGINNINGS: readonly (readonly number[])[] = [
  [0xff, 0xd8, 0xff], // JPEG
  [0x89, 0x50, 0x4e, 0x47], // PNG
  [0x47, 0x49, 0x46, 0x38], // GIF
  [0x52, 0x49, 0x46, 0x46], // RIFF: WebP, AVI, WAV
  [0x49, 0x49, 0x2a, 0x00], [0x4d, 0x4d, 0x00, 0x2a], // TIFF, and most cameras' raw files
  [0x1a, 0x45, 0xdf, 0xa3], // Matroska, WebM
  [0x25, 0x50, 0x44, 0x46], // PDF
  [0x50, 0x4b, 0x03, 0x04], [0x50, 0x4b, 0x05, 0x06], [0x50, 0x4b, 0x07, 0x08], // ZIP
];
/** The names a phone's video or HEIC photograph can begin with, after four bytes of length. */
const FIRST_NAMES = new Set(['ftyp', 'moov', 'mdat', 'wide', 'free', 'skip']);

/**
 * Whether these bytes are the start of a file in its own right. The later parts of a video are
 * cut from its frames, whose bytes could be anything, so the shortest of these marks are asked
 * for with a little more of what follows them: a true part that began with one by chance would
 * be refused however often it was sent.
 */
function startsAFile(b: Uint8Array): boolean {
  if (BEGINNINGS.some((mark) => mark.every((v, i) => b[i] === v))) return true;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  if (b.length >= 8 && FIRST_NAMES.has(String.fromCharCode(...b.subarray(4, 8)))) return true;
  // BMP: "BM", and then two gaps that are always empty.
  if (b.length >= 10 && b[0] === 0x42 && b[1] === 0x4d && view.getUint32(6) === 0) return true;
  // Markup: "<" and the start of a name, "!", "?" or "/", after any blank space, and readable for as far as we look.
  const text = new TextDecoder('latin1').decode(b.subarray(0, 64)).replace(/^\u00ef\u00bb\u00bf/, '');
  return /^\s*<[a-z!?/][\t\n\r\x20-\xff]*$/i.test(text);
}

export const POST: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;

  const user = HOSTED ? userOf(request) : null;
  if (user && (await countHit(`rl:video:${user.email}`, 3600)) > UPLOADS_PER_HOUR) {
    return json({ error: 'too many videos in the last hour — try again shortly' }, 429);
  }

  const kind = new URL(request.url).searchParams.get('kind');
  if (kind !== 'clip' && kind !== 'first' && kind !== 'rest') return json({ error: 'expected a piece of a video' }, 400);

  const most = kind === 'clip' ? MAX_CLIP_BYTES : PART_BYTES;
  if (Number(request.headers.get('content-length') ?? 0) > most) return json({ error: TOO_BIG }, 400);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.length > most) return json({ error: TOO_BIG }, 400);
  if (!bytes.length) return json({ error: 'part of the video arrived empty — add it again' }, 400);

  if (kind === 'rest' && startsAFile(bytes)) return json({ error: 'part of the video didn’t arrive as it should — add the video again' }, 400);

  let facts = null;
  try {
    if (kind === 'clip' && checkWhole(bytes).sound) return json({ error: 'the short clip for the map should have no sound' }, 400);
    if (kind === 'first') facts = checkFirst(bytes);
  } catch (e) {
    if (e instanceof Mp4Error) return json({ error: e.message }, 400);
    throw e;
  }
  if (facts && facts.total > MAX_FULL_BYTES) return json({ error: TOO_BIG }, 400);
  if (facts && facts.secs > MAX_VIDEO_SECS + 1) return json({ error: `that video is too long — the site takes up to ${MAX_VIDEO_SECS} seconds` }, 400);

  try {
    const token = await getStore().stage(bytes);
    const piece = { token, bytes: bytes.length };
    if (kind === 'first') return json({ ...piece, ...facts!, receipt: signReceipt({ kind, ...piece, ...facts! }) } satisfies VideoFirstStaged);
    return json({ ...piece, receipt: signReceipt({ kind, ...piece }) } satisfies VideoStaged);
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
};
