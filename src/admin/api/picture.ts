/**
 * POST /api/admin/picture  { slug, isNew, version, picture, staged } → { commit, versions, href }
 *
 * A thin wrapper around picture.ts, which checks and plans everything. Like the
 * entry saves, it re-checks it all itself and never trusts the page.
 *
 *   400 { error }                  a bad request
 *   409 { error: 'conflict', paths }  the file changed, or the address is taken
 *   422 { error: 'problems', problems }  Markdown that wouldn't build
 *   429                            too many saves
 *
 * A new video's item in `picture.photos` also carries `video: { clip, parts }`, the receipts
 * /api/admin/video answered with. One already in the picture needs nothing sent.
 */
import type { APIRoute } from 'astro';
import { getStore, ConflictError } from '../store/index.ts';
import { checkPicture, pictureEdits, picturePath, readPicture, settleVideos, PictureError, type PicturePhoto } from '../picture.ts';
import { photoToken, readReceipt } from '../receipt.ts';
import { homeSafe, HomeRefusal } from '../home-guard.ts';
import { countriesOf } from '../trip-countries.ts';
import { guard, json, userOf } from '../guard.ts';
import { HOSTED } from '../mode.ts';
import { countHit } from '../kv.ts';

export const prerender = false;

const SAVES_PER_HOUR = 60;

/**
 * The site serves a full video joined from its parts (scripts/join-video.ts). Hosted, the build
 * after the save does that; on the laptop there is no build, so it is done here: only under
 * `astro dev`, and never hosted. The script is opened when it is needed and not before, so the
 * hosted function never loads it. The save is already made, so nothing that goes wrong here may
 * undo its answer.
 */
async function showLocally(): Promise<void> {
  if (import.meta.env?.DEV && !HOSTED) {
    try {
      const { joinVideos } = await import('../../../scripts/join-video.ts');
      await joinVideos(process.cwd());
    } catch (e) {
      console.warn(`videos: ${(e as Error).message}`);
    }
  }
}

export const POST: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;

  const user = HOSTED ? userOf(request) : null;
  if (user && (await countHit(`rl:save:${user.email}`, 3600)) > SAVES_PER_HOUR) {
    return json({ error: 'too many saves in the last hour — try again shortly' }, 429);
  }

  let input: Record<string, unknown> | null;
  try { input = (await request.json()) as Record<string, unknown>; } catch { input = null; }
  if (!input || typeof input !== 'object') return json({ error: 'expected a picture' }, 400);

  const slug = typeof input.slug === 'string' ? input.slug : '';
  const isNew = input.isNew === true;
  const version = typeof input.version === 'string' ? input.version : null;
  if (!Array.isArray(input.staged ?? [])) return json({ error: 'expected a list of uploaded photos' }, 400);
  const staged = ((input.staged ?? []) as { src?: unknown; token?: unknown }[]).map((s) => ({
    src: String(s?.src ?? ''), token: String(s?.token ?? ''),
  }));

  const store = getStore();
  const tripIds = (await store.list('src/content/trips', '.mdx')).map((p) => p.split('/').pop()!.replace(/\.mdx$/, ''));

  let checked;
  try { checked = checkPicture(input.picture, { slug, tripIds }); } catch (e) {
    if (e instanceof PictureError) return json({ error: e.message }, 400);
    throw e;
  }
  if (checked.problems.length) return json({ error: 'problems', problems: checked.problems }, 422);

  let current: { text: string; version: string } | null = null;
  try { current = await store.read(picturePath(slug)); } catch { current = null; }
  if (isNew && current) return json({ error: 'a picture already has that web address' }, 409);
  if (!isNew && !current) return json({ error: 'not a picture' }, 404);

  // Home never goes on the map. A position the file already holds is not this save's doing;
  // a new one is checked whatever the page says about it.
  if (checked.meta.location) {
    let was = null;
    if (current) { try { was = readPicture(current.text).meta.location; } catch { was = null; } }
    try {
      homeSafe(checked.meta.location, {
        was,
        source: (input.picture as { location?: { source?: unknown } } | null)?.location?.source,
        countries: checked.meta.trip ? await countriesOf(checked.meta.trip) : undefined,
      });
    } catch (e) {
      if (e instanceof HomeRefusal) return json({ error: e.message }, 400);
      throw e;
    }
  }

  // Said before the videos are looked at: against a file that has moved on, they could only be misread.
  if (current && version !== current.version) return json({ error: 'conflict', paths: [picturePath(slug)] }, 409);

  let plan;
  let videos;
  try {
    let was: PicturePhoto[] = [];
    // A stored file that can't be read has no videos to keep; the editor can't have loaded it either.
    if (current) { try { was = readPicture(current.text).meta.photos; } catch { was = []; } }
    const settled = settleVideos({
      photos: checked.meta.photos, sent: (input.picture as { photos?: unknown } | null)?.photos, was, staged, open: readReceipt,
    });
    videos = settled.files;
    plan = pictureEdits({ slug, meta: { ...checked.meta, photos: settled.photos }, body: checked.body, current, version, staged, openPhoto: photoToken, videos });
  } catch (e) {
    if (e instanceof PictureError) return json({ error: e.message }, 400);
    throw e;
  }
  if ('conflict' in plan) return json({ error: 'conflict', paths: [picturePath(slug)] }, 409);

  const href = `/admin/pictures/${slug}`;
  if (!plan.edits.length) return json({ commit: null, versions: {}, href });

  try {
    const saved = await store.write(plan.edits, plan.message, user?.author);
    if (videos.added.length || videos.removed.length) await showLocally();
    return json({ ...saved, href });
  } catch (e) {
    if (e instanceof ConflictError) return json({ error: 'conflict', paths: e.paths }, 409);
    const msg = (e as Error).message;
    return json({ error: msg }, /^(not a photo path|photos can only|an edit needs|bad path)/.test(msg) ? 400 : 500);
  }
};
