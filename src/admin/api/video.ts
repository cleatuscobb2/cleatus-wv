/**
 * POST /api/admin/video?kind=clip|first|rest — upload one piece of a video (raw bytes as the body).
 *
 * The browser makes a video's files itself (views/video/prepare.ts) and cuts the full one into
 * parts that each fit under Vercel's request limit. Here each piece is checked (mp4.ts): the
 * light clip whole, and the full video by its first part, where everything a file can say about
 * where it was filmed would be. Like a photograph it is staged, not committed.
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
