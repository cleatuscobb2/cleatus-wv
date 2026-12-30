/**
 * POST /api/admin/reel — save a trip's reel, or take it off, as one commit.
 *
 *   save    { trip, version, plan, tall, wide }  → { commit, versions, reel }
 *   remove  { trip, version, remove: true }      → { commit, versions, reel: null }
 *
 * `version` is the reel's file as the page loaded it, null when the trip had none. `tall` and
 * `wide` are the two cuts, each { still, parts }: the receipts /api/admin/photo and
 * /api/admin/video answered with (receipt.ts), which are all that is believed about them.
 *
 * The plan is held to what the trip has, read fresh from the store (reel-media.ts, reel.ts).
 * No address in the request, or in the stored file, is ever used as one: where files go and which
 * ones are deleted is worked out here, from the trip's id and what is in the reel's own folders.
 *
 *   400 { error }                     words fit to show
 *   404                               no such trip
 *   409 { error: 'conflict', paths }  the reel has changed since it was loaded
 *   429                               too many saves
 */
import type { APIRoute } from 'astro';
import { getStore, ConflictError, type ContentStore, type Edit } from '../store/index.ts';
import { readPlan, reelSecs, SHAPES, type Reel, type ReelFile, type ReelMedia, type ReelPlan, type Shape } from '../reel.ts';
import { cutStill, nextCut, reelPath, stillFolder, tripMedia, videoFolder } from '../reel-media.ts';
import { readReceipt } from '../receipt.ts';
import { showLocally } from '../show-videos.ts';
import { readTrip } from '../trip-edit.ts';
import { MAX_FULL_BYTES, MAX_PARTS, videoPaths } from '../video-rules.ts';
import { guard, json, userOf } from '../guard.ts';
import { HOSTED } from '../mode.ts';
import { countHit } from '../kv.ts';

export const prerender = false;

const TRIP_ID = /^[a-z0-9-]+$/;
const SAVES_PER_HOUR = 60;
/** One part of a reel's video, and nothing else that might be in the folder. */
const OLD_PART = /^\d{2,3}-(tall|wide)\.mp4\.p(?!00)\d{2}$/;

export const POST: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;

  const user = HOSTED ? userOf(request) : null;
  if (user && (await countHit(`rl:save:${user.email}`, 3600)) > SAVES_PER_HOUR) {
    return json({ error: 'too many saves in the last hour — try again shortly' }, 429);
  }

  let input: Record<string, unknown> | null;
  try { input = (await request.json()) as Record<string, unknown> | null; } catch { input = null; }
  if (!input || typeof input !== 'object') return json({ error: 'expected a reel' }, 400);
  const trip = typeof input.trip === 'string' ? input.trip : '';
  if (!TRIP_ID.test(trip)) return json({ error: 'not a trip' }, 400);

  const store = getStore();
  let name;
  try { name = readTrip((await store.read(`src/content/trips/${trip}.mdx`)).text).shortTitle || trip; } catch { return json({ error: 'not a trip' }, 404); }

  const path = reelPath(trip);
  const current = await store.read(path).catch(() => null);
  if ((current?.version ?? null) !== (input.version ?? null)) return json({ error: 'conflict', paths: [path] }, 409);

  /** The reel's file and everything it names go in one commit, so it can never name a file that isn't there. */
  const commit = async (edits: Edit[], message: string, reel: Reel | null) => {
    try {
      const saved = await store.write(edits, message, user?.author);
      await showLocally();
      return json({ ...saved, reel });
    } catch (e) {
      if (e instanceof ConflictError) return json({ error: 'conflict', paths: e.paths }, 409);
      return json({ error: (e as Error).message }, 500);
    }
  };

  let old: Edit[];
  let media: ReelMedia[];
  let number: number;
  try {
    old = await oldParts(store, trip);
    if (input.remove === true) {
      // Only ever together with the file that names them: parts alone are left for the next save to clear.
      if (!current) return json({ commit: null, versions: {}, reel: null });
      return await commit([{ path, remove: true, baseVersion: current.version }, ...old], `Remove the trip reel for ${name}`, null);
    }
    media = await tripMedia(store, trip);
    number = nextCut([...(await store.listDir(stillFolder(trip))), ...(await store.listDir(videoFolder(trip)))]);
  } catch { return json({ error: 'the site couldn’t look through this trip’s photos — try again' }, 500); }

  let plan: ReelPlan;
  let tall: Cut;
  let wide: Cut;
  try {
    plan = readPlan(input.plan, media);
    tall = cutOf(input.tall, 'tall', cutStill(trip, number, 'tall'), reelSecs(plan));
    wide = cutOf(input.wide, 'wide', cutStill(trip, number, 'wide'), reelSecs(plan));
  } catch (e) { return json({ error: (e as Error).message }, 400); }

  const reel: Reel = { ...plan, tall: tall.file, wide: wide.file };
  return commit(
    [{ path, text: `${JSON.stringify(reel, null, 2)}\n`, baseVersion: current?.version ?? null }, ...tall.edits, ...wide.edits, ...old],
    `${current ? 'Edit the' : 'New'} trip reel for ${name}: ${plan.shots.length} shots, ${Math.round(reelSecs(plan))} seconds`,
    reel,
  );
};

/**
 * What a save clears away: every part of a video in this trip's reel folder. Read from the folder,
 * not from the stored reel, so a reel's file that was changed by hand can't have anything else
 * deleted, and one that was deleted by hand leaves nothing behind. The stills stay, as a removed
 * photograph's file does, which keeps their numbers from being used again.
 */
async function oldParts(store: ContentStore, trip: string): Promise<Edit[]> {
  const dir = videoFolder(trip);
  return (await store.listDir(dir)).filter((f) => OLD_PART.test(f)).map((f) => ({ path: `${dir}/${f}`, remove: true, baseVersion: null }));
}

interface Cut { file: ReelFile; edits: Edit[] }

/** One cut, from the receipts the page sent, or an Error with words fit to show. `secs` is how long the plan says it is. */
function cutOf(sent: unknown, shape: Shape, still: string, secs: number): Cut {
  const cut = shape === 'tall' ? 'the phone cut' : 'the laptop cut';
  const refuse = (why: string): never => { throw new Error(`${cut} ${why}`); };
  const { still: photo, parts } = (sent ?? {}) as { still?: unknown; parts?: unknown };
  if (!Array.isArray(parts) || !parts.length || parts.length > MAX_PARTS) return refuse('didn’t arrive in full — send it again');
  const picture = readReceipt(photo);
  const pieces = parts.map((p) => readReceipt(p) ?? refuse('was uploaded too long ago — send it again'));
  if (!picture) return refuse('was uploaded too long ago — send it again');

  const [first, ...rest] = pieces;
  if (picture.kind !== 'photo' || first.kind !== 'first' || rest.some((r) => r.kind !== 'rest')) return refuse('has its pieces out of order — send it again');
  const bytes = pieces.reduce((n, r) => n + r.bytes, 0);
  if (bytes !== first.total || bytes > MAX_FULL_BYTES) return refuse('didn’t arrive in full — send it again');
  // A video is cut into equal parts and what is left over. A later part says nothing of which it is,
  // so this and no part coming twice are as much of their order as can be told from here.
  const uneven = rest.some((r, i) => (i < rest.length - 1 ? r.bytes !== first.bytes : r.bytes > first.bytes));
  if (uneven || new Set(pieces.map((r) => r.token)).size < pieces.length) return refuse('has its pieces out of order — send it again');

  const { w, h } = SHAPES[shape];
  if (picture.w !== w || picture.h !== h || first.w !== w || first.h !== h) return refuse(`isn’t ${w} by ${h} — make the reel again`);
  if (first.sound) return refuse('has sound in it, and a reel is silent — make the reel again');
  if (Math.abs(first.secs - secs) > 1) return refuse('isn’t as long as the reel it was made from — make the reel again');

  const at = videoPaths(still);
  return {
    file: { src: at.src, still, w, h, secs: Math.round(first.secs * 100) / 100, bytes, parts: pieces.length },
    edits: [
      { path: `assets${still}`, staged: picture.token, baseVersion: null },
      ...pieces.map((r, i): Edit => ({ path: at.partFile(i + 1), staged: r.token, baseVersion: null })),
    ],
  };
}
