/**
 * POST /api/admin/reel — save a trip's reel, or take it off, as one commit.
 *
 *   save    { trip, version, plan, tall, wide, picked? }  → { commit, versions, reel }
 *   remove  { trip, version, remove: true }      → { commit, versions, reel: null }
 *
 * `version` is the reel's file as the page loaded it, null when the trip had none. `tall` and
 * `wide` are the two cuts, each { still, parts }: the receipts /api/admin/photo and
 * /api/admin/video answered with (receipt.ts), which are all that is believed about them.
 *
 * The plan is held to what the trip has, flights and all, read fresh from the store (reel-media.ts, reel.ts).
 * No address in the request, or in the stored file, is ever used as one: where files go and which
 * ones are deleted is worked out here, from the trip's id and what is in the reel's own folders.
 *
 *   400 { error, again }              words fit to show. `again` says what would help when it is about a
 *                                     cut: 'send' the same one again, or 'make' it again
 *   404                               no such trip
 *   409 { error: 'conflict', paths }  the reel has changed since it was loaded
 *   429                               too many saves
 *
 * `picked` is the pictures chosen for it on the trip's own page (`reelPhotos` in the trip's file),
 * sent when this reel was made from them. They have then been used, and the save takes that line away
 * in the same commit: from there on the reel says what is in it. Others chosen since are left to wait.
 *
 * On a poor connection a save can land and its answer be lost, and the page then asks again. The
 * same save asked for twice is answered as done, with no second commit: `commit` is null.
 */
import type { APIRoute } from 'astro';
import { getStore, ConflictError, type ContentStore, type Edit } from '../store/index.ts';
import { readPlan, reelSecs, SHAPES, type Flight, type Reel, type ReelFile, type ReelMedia, type ReelPlan, type Shape } from '../reel.ts';
import { cutStill, nextCut, reelPath, stillFolder, tripFlights, tripMedia, under, videoFolder } from '../reel-media.ts';
import { readReceipt } from '../receipt.ts';
import { showLocally } from '../show-videos.ts';
import { readTrip, reelPhotosUsed } from '../trip-edit.ts';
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
  let input: Record<string, unknown> | null;
  try { input = (await request.json()) as Record<string, unknown> | null; } catch { input = null; }
  if (!input || typeof input !== 'object') return json({ error: 'expected a reel' }, 400);
  const trip = typeof input.trip === 'string' ? input.trip : '';
  if (!TRIP_ID.test(trip)) return json({ error: 'not a trip' }, 400);

  const store = getStore();
  const path = reelPath(trip);
  let name: string;
  let current: Stored | null;
  const at = `src/content/trips/${trip}.mdx`;
  /** The trip's file without the pictures this reel was made from, when they are still waiting there. */
  let used: Edit[];
  try {
    // By the folder's list, so that GitHub being down for a moment isn't taken for a file that isn't there.
    if (!(await under(store, 'src/content/trips', '.mdx')).includes(at)) return json({ error: 'not a trip' }, 404);
    const file = await store.read(at);
    name = shortName(file.text) || trip;
    used = withoutWaiting(at, file, input.picked);
    current = await storedReel(store, trip);
  } catch { return json({ error: 'the site couldn’t look at this trip just now — try again' }, 500); }

  // Counted once the site has been read: the page asks again by itself while that fails, and one press
  // of a button must not use up an hour's saves.
  if (user && (await countHit(`rl:save:${user.email}`, 3600)) > SAVES_PER_HOUR) {
    return json({ error: 'too many saves in the last hour — try again shortly' }, 429);
  }

  const conflict = (paths = [path]) => json({ error: 'conflict', paths }, 409);
  const changed = (current?.version ?? null) !== (input.version ?? null);
  // Off already: by this very request, when its answer was lost, or by the other person.
  if (input.remove === true && !current) return json({ commit: null, versions: {}, reel: null });
  if (changed && (input.remove === true || !current)) return conflict();
  const done = (was: Stored) => json({ commit: null, versions: { [path]: was.version }, reel: JSON.parse(was.text) });

  /** The reel's file and everything it names go in one commit, so it can never name a file that isn't there. */
  const commit = async (edits: Edit[], message: string, reel: Reel | null, waiting: Edit[] = [], tries = 1): Promise<Response> => {
    try {
      const saved = await store.write([...edits, ...waiting], message, user?.author);
      await showLocally();
      return json({ ...saved, reel });
    } catch (e) {
      if (!(e instanceof ConflictError)) return json({ error: (e as Error).message }, 500);
      // Only the trip's own file has changed: no reason to refuse its reel. It is looked at again, and the second time left alone.
      if (waiting.length && e.paths.every((p) => p === at)) {
        const again = tries > 1 ? [] : await getStore().read(at).then((file) => withoutWaiting(at, file, input.picked), () => []);
        return commit(edits, message, reel, again, tries + 1);
      }
      // The first asking may have landed while this one was on its way. A store keeps what it has read, so a new one looks.
      const now = await storedReel(getStore(), trip).catch(() => null);
      return reel && now && isSame(now.text, reel) ? done(now) : conflict(e.paths);
    }
  };

  let old: Edit[];
  let media: ReelMedia[];
  let flights: Flight[];
  let number: number;
  try {
    old = await oldParts(store, trip);
    if (input.remove === true) {
      // Only ever together with the file that names them: parts alone are left for the next save to clear.
      return await commit([{ path, remove: true, baseVersion: current!.version }, ...old], `Remove the trip reel for ${name}`, null);
    }
    media = await tripMedia(store, trip);
    flights = await tripFlights(store, trip);
    number = nextCut([...(await store.listDir(stillFolder(trip))), ...(await store.listDir(videoFolder(trip)))]);
  } catch { return json({ error: 'the site couldn’t look through this trip’s photos — try again' }, 500); }

  let plan: ReelPlan;
  let tall: Cut;
  let wide: Cut;
  try {
    plan = readPlan(input.plan, media, flights);
    tall = cutOf(input.tall, 'tall', cutStill(trip, number, 'tall'), reelSecs(plan));
    wide = cutOf(input.wide, 'wide', cutStill(trip, number, 'wide'), reelSecs(plan));
  } catch (e) {
    if (changed) return conflict();
    return json({ error: (e as Error).message, ...(e instanceof CutRefused ? { again: e.again } : {}) }, 400);
  }

  const reel: Reel = { ...plan, tall: tall.file, wide: wide.file };
  if (changed) return isSame(current!.text, reel) ? done(current!) : conflict();
  return commit(
    [{ path, text: `${JSON.stringify(reel, null, 2)}\n`, baseVersion: current?.version ?? null }, ...tall.edits, ...wide.edits, ...old],
    `${current ? 'Edit the' : 'New'} trip reel for ${name}: ${plan.shots.length} shots, ${Math.round(reelSecs(plan))} seconds`,
    reel, used,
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

interface Stored { text: string; version: string }

/** The trip's reel as it is in the store, or null when it has none. Throws when that can't be told. */
async function storedReel(store: ContentStore, trip: string): Promise<Stored | null> {
  const path = reelPath(trip);
  return (await under(store, path.slice(0, path.lastIndexOf('/')), '.json')).includes(path) ? store.read(path) : null;
}

/** Whether a stored reel is this one, saved a moment ago: the same plan, and the same two videos under whatever number. */
function isSame(text: string, reel: Reel): boolean {
  const facts = ({ tall, wide, ...plan }: Reel) => JSON.stringify([plan, ...[tall, wide].map((c) => [c.w, c.h, c.secs, c.bytes, c.parts])]);
  try { return facts(JSON.parse(text)) === facts(reel); } catch { return false; }
}

/** What the save calls the trip in its message. One that can't be made out goes by its id. */
function shortName(text: string): string {
  try { return readTrip(text).shortTitle; } catch { return ''; }
}

/**
 * The trip's file without the pictures waiting for a reel, when they are the very ones this reel was
 * made from. A file that can't be made out is left as it is: it is no reason to refuse a reel.
 */
function withoutWaiting(path: string, file: Stored, picked: unknown): Edit[] {
  try {
    if (!Array.isArray(picked) || JSON.stringify(readTrip(file.text).reelPhotos) !== JSON.stringify(picked)) return [];
    const text = reelPhotosUsed(file.text);
    return text === file.text ? [] : [{ path, text, baseVersion: file.version }];
  } catch { return []; }
}

interface Cut { file: ReelFile; edits: Edit[] }

/** A cut that can't be used as it was sent, and what would help: sending it again, or making it again. */
class CutRefused extends Error {
  again: 'send' | 'make';
  constructor(message: string, again: 'send' | 'make') {
    super(message);
    this.again = again;
  }
}

/** One cut, from the receipts the page sent, or an Error with words fit to show. `secs` is how long the plan says it is. */
function cutOf(sent: unknown, shape: Shape, still: string, secs: number): Cut {
  const cut = shape === 'tall' ? 'the phone cut' : 'the laptop cut';
  const refuse = (why: string): never => { throw new CutRefused(`${cut} ${why}`, why.endsWith('make the reel again') ? 'make' : 'send'); };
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
