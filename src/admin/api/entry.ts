/**
 * The prose editor's two endpoints (see mdx.ts for what is and isn't allowed):
 *
 *   POST /api/admin/preview  { body, marks? }                          → { problems, html }
 *   POST /api/admin/entry    { path, version, title, body, draft?, tags?, bethCried?, meters?, location?, arrivedBy?, photos? } → { commit, versions }
 *   POST /api/admin/new      { trip, slug, title, date, day, authors, draft, body, tags?, bethCried?, photos?, newTrip? }
 *
 * `newTrip` starts the trip as well (trip-new.ts), in the same commit as its
 * first entry.
 *
 * `photos` are uploads from /api/admin/photo: [{ src, token }], committed with
 * the text in one commit. `token` is the receipt that route signed (receipt.ts):
 * nothing else is taken for a photograph.
 *
 * `marks` are the grammar check's spots, [start, end, id, kind] in the body's
 * own characters; the preview underlines them (mdx.ts).
 *
 * Preview never writes. Save re-checks everything itself — it never trusts that
 * the page showed no problems — and refuses with the list if there are any, so
 * an entry that would break the build can't reach the repository.
 */
import type { APIRoute } from 'astro';
import { getStore, ConflictError, type Author, type Edit } from '../store/index.ts';
import { checkBody, joinEntry, renderPreview, splitEntry, type Mark } from '../mdx.ts';
import { KINDS, type Kind } from '../grammar-core.ts';
import { jsonOr, line, lineBefore, list, locationLine, metersLine, replaceLine, splitFrontmatter, upsertLine, wayLine } from '../frontmatter.ts';
import { newTripFile, validateNewTrip } from '../trip-new.ts';
import { readTrip } from '../trip-edit.ts';
import { checkPosition, homeSafe, homeZones } from '../home-guard.ts';
import { countriesOf } from '../trip-countries.ts';
import { TAGS } from '../../data/tags.ts';
import { guard, json, userOf } from '../guard.ts';
import { HOSTED } from '../mode.ts';
import { countHit } from '../kv.ts';
import { photoToken } from '../receipt.ts';
import { photoExpired } from '../store/types.ts';

export const prerender = false;

const ENTRY_PATH = /^src\/content\/entries\/[a-z0-9-]+\/[a-z0-9-]+\.mdx$/;
const MAX_BODY = 200_000;
const SAVES_PER_HOUR = 60;

/** Tags from the page, checked against the vocabulary and put in its order. Undefined when not sent. */
function tagsOf(raw: unknown): string[] | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw) || !raw.every((t) => (TAGS as readonly string[]).includes(t))) throw new Error('tags must come from src/data/tags.ts');
  return TAGS.filter((t) => raw.includes(t));
}

async function readJson(request: Request) {
  try { return (await request.json()) as Record<string, unknown>; } catch { return null; }
}

/** The grammar check's spots, or none if anything about them is off: the preview still renders. */
function marksOf(raw: unknown, length: number): Mark[] {
  if (!Array.isArray(raw) || raw.length > 500) return [];
  const out: Mark[] = [];
  for (const m of raw) {
    if (!Array.isArray(m)) return [];
    const [start, end, id, kind] = m as unknown[];
    if (![start, end, id].every(Number.isInteger) || !KINDS.includes(kind as Kind)) return [];
    if ((start as number) < 0 || (end as number) <= (start as number) || (end as number) > length) return [];
    out.push({ start: start as number, end: end as number, id: id as number, kind: kind as string });
  }
  return out;
}

export const preview: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;
  const body = await readJson(request);
  const text = typeof body?.body === 'string' ? body.body : null;
  if (text == null || text.length > MAX_BODY) return json({ error: 'expected a body' }, 400);

  const result = checkBody(text);
  const marks = marksOf(body?.marks, text.length);
  return json({
    problems: result.problems,
    html: result.tree ? renderPreview(result.tree, marks.length ? { source: text, marks } : undefined) : null,
  });
};

export const save: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;

  const user = HOSTED ? userOf(request) : null;
  if (user && (await countHit(`rl:save:${user.email}`, 3600)) > SAVES_PER_HOUR) {
    return json({ error: 'too many saves in the last hour — try again shortly' }, 429);
  }

  const input = await readJson(request);
  const path = String(input?.path ?? '');
  const newBody = typeof input?.body === 'string' ? input.body : null;
  const title = String(input?.title ?? '').replace(/\s+/g, ' ').trim();
  if (!ENTRY_PATH.test(path)) return json({ error: 'not an entry' }, 400);
  if (newBody == null || newBody.length > MAX_BODY) return json({ error: 'expected a body' }, 400);
  if (!title || title.length > 200) return json({ error: 'the title must be 1–200 characters' }, 400);

  let tags;
  try { tags = tagsOf(input?.tags); } catch (e) { return json({ error: (e as Error).message }, 400); }

  const checked = checkBody(newBody);
  if (checked.problems.length) return json({ error: 'problems', problems: checked.problems }, 422);

  const store = getStore();
  let current;
  try { current = await store.read(path); } catch { return json({ error: 'not an entry' }, 404); }
  if (current.version !== input?.version) return json({ error: 'conflict', paths: [path] }, 409);

  const [, , , trip, file] = path.split('/');
  const slug = file.replace(/\.mdx$/, '');
  const { head, imported } = splitEntry(current.text);
  const { head: fm, rest } = splitFrontmatter(head);
  let photos;
  try {
    const countries = hasPosition(input?.location) || hasPosition(input?.photos) ? await countriesOf(trip) : [];
    // Home never goes on the map: said plainly, before anything is written. A position the file already
    // holds is not this save's doing; a new one is checked whatever the page says about it.
    if (input && 'location' in input) homeSafe(input.location, { was: jsonOr(line(fm, 'location'), null), countries });
    photos = await photoEdits(input?.photos, trip, slug, newBody, countries);
  } catch (e) { return json({ error: (e as Error).message }, 400); }

  let nextFm = replaceLine(fm, 'title', JSON.stringify(title));
  try {
    if (typeof input?.draft === 'boolean') nextFm = replaceLine(nextFm, 'draft', String(input.draft));
    if (tags) nextFm = replaceLine(nextFm, 'tags', list(tags));
    if (typeof input?.bethCried === 'boolean') nextFm = replaceLine(nextFm, 'bethCried', String(input.bethCried));
    // Sent (even as null) means set or clear; absent means leave alone.
    if (input && 'meters' in input) nextFm = upsertLine(nextFm, 'meters', metersLine(input.meters));
    if (input && 'location' in input) {
      nextFm = upsertLine(nextFm, 'location', locationLine(input.location), lineBefore(nextFm, 'location'));
    }
    if (input && 'arrivedBy' in input) nextFm = upsertLine(nextFm, 'arrivedBy', wayLine(input.arrivedBy), lineBefore(nextFm, 'arrivedBy'));
  } catch (e) {
    return json({ error: (e as Error).message }, 422);
  }
  const text = joinEntry(nextFm + rest, newBody, [...new Set([...checked.components, ...imported])]);
  if (text === current.text && !photos.length) return json({ commit: null, versions: {}, ...leftOff(photos) });

  const n = photos.filter((e) => e.staged).length;
  const what = n ? ` (+${n} ${n === 1 ? 'photo' : 'photos'})` : '';
  return commit(
    [...(text === current.text ? [] : [{ path, text, baseVersion: current.version }]), ...photos],
    `Edit entry ${trip}/${slug}: “${title}”${what}`, user?.author, leftOff(photos),
  );
};

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_PHOTOS = 60;

/** One line of an entry's `_coords.json` — the format `npm run import:photos` writes. */
interface Point { file: string; lat: number; lng: number; taken?: string }

/**
 * The photographs uploaded for this save: each must live in this entry's own
 * folder, carry the upload's receipt, and actually appear in the text. Where the
 * camera recorded a position, it comes back as a point for `_coords.json`.
 */
async function photoEdits(raw: unknown, trip: string, slug: string, body: string, tripCountries: string[]): Promise<Photos> {
  if (raw == null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_PHOTOS) throw new Error(`at most ${MAX_PHOTOS} new photographs at a time`);
  const seen = new Set<string>();
  const out: Edit[] = [];
  const points: Point[] = [];
  for (const p of raw as { src?: unknown; token?: unknown; lat?: unknown; lng?: unknown; taken?: unknown }[]) {
    const src = String(p?.src ?? '');
    const prefix = `/photos/${trip}/${slug}/`;
    if (!src.startsWith(prefix)) throw new Error(`a photograph is outside this entry's folder: ${src}`);
    if (!body.includes(`src="${src}"`)) continue; // uploaded, then removed from the text: leave it out
    if (seen.has(src)) continue;
    seen.add(src);
    const held = photoToken(p?.token);
    if (!held) throw new Error(photoExpired(src));
    out.push({ path: `assets${src}`, staged: held, baseVersion: null });

    const lat = Number(p?.lat);
    const lng = Number(p?.lng);
    if (p?.lat != null && p?.lng != null && Number.isFinite(lat) && Number.isFinite(lng)
        && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng)) {
      const taken = typeof p?.taken === 'string' && !Number.isNaN(Date.parse(p.taken)) ? new Date(p.taken).toISOString() : undefined;
      points.push({ file: src.slice(prefix.length), lat: +lat.toFixed(6), lng: +lng.toFixed(6), ...(taken ? { taken } : {}) });
    }
  }
  // A photograph's position is nobody's deliberate choice, so it gets the stricter check:
  // in one of the trip's countries, and never near home. The photograph itself is kept.
  const kept = points.filter((pt) => checkPosition(pt.lat, pt.lng, { source: 'photo', countries: tripCountries }).ok);
  const coords = kept.length ? await coordsEdit(trip, slug, kept) : null;
  const edits: Photos = coords ? [...out, coords] : out;
  edits.positionsLeftOff = points.length - kept.length;
  edits.settingUnread = points.length > 0 && homeZones().bad;
  return edits;
}

/** The edits for a save's photographs, and how many of their positions were kept off the map. */
type Photos = Edit[] & { positionsLeftOff?: number; settingUnread?: boolean };
const leftOff = (photos: Photos) => (photos.positionsLeftOff
  ? { positionsLeftOff: photos.positionsLeftOff, ...(photos.settingUnread ? { positionsLeftOffWhy: 'config' } : {}) }
  : {});

/** Something that carries a latitude: a location, or a list of photographs. */
function hasPosition(raw: unknown): boolean {
  if (Array.isArray(raw)) return raw.some(hasPosition);
  const v = raw as { lat?: unknown } | null | undefined;
  return v != null && typeof v === 'object' && v.lat != null && v.lat !== '';
}

/**
 * Adds these points to the folder's `_coords.json` (creating it if needed),
 * replacing any earlier line for the same file. Refuses rather than overwrite a
 * file it can't read.
 */
async function coordsEdit(trip: string, slug: string, points: Point[]): Promise<Edit> {
  const path = `assets/photos/${trip}/${slug}/_coords.json`;
  const current = await getStore().read(path).catch(() => null);
  let list: Point[] = [];
  if (current) {
    try { list = JSON.parse(current.text); } catch { throw new Error(`${path} isn't valid JSON — fix it before adding photos here`); }
    if (!Array.isArray(list)) throw new Error(`${path} isn't a list — fix it before adding photos here`);
  }
  const fresh = new Set(points.map((p) => p.file));
  const merged = [...list.filter((p) => !fresh.has(p.file)), ...points]
    .sort((a, b) => (a.taken ?? '').localeCompare(b.taken ?? '') || a.file.localeCompare(b.file));
  return { path, text: JSON.stringify(merged, null, 2), baseVersion: current?.version ?? null };
}

async function commit(edits: Edit[], message: string, author?: Author, extra: Record<string, unknown> = {}) {
  try {
    return json({ ...(await getStore().write(edits, message, author)), ...extra });
  } catch (e) {
    if (e instanceof ConflictError) return json({ error: 'conflict', paths: e.paths }, 409);
    const msg = (e as Error).message;
    // Shape errors from the store (a bad photo path or token) are the request's fault.
    return json({ error: msg }, /^(not a photo path|photos can only|an edit needs|bad path)/.test(msg) ? 400 : 500);
  }
}

/** POST /api/admin/new — create an entry (and its photographs) in one commit. */
export const create: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;

  const user = HOSTED ? userOf(request) : null;
  if (user && (await countHit(`rl:save:${user.email}`, 3600)) > SAVES_PER_HOUR) {
    return json({ error: 'too many saves in the last hour — try again shortly' }, 429);
  }

  const input = await readJson(request);
  const trip = String(input?.trip ?? '');
  const slug = String(input?.slug ?? '');
  const title = String(input?.title ?? '').replace(/\s+/g, ' ').trim();
  const date = String(input?.date ?? '');
  const day = input?.day == null || input.day === '' ? null : Number(input.day);
  const authors = (['andy', 'beth'] as const).filter((a) => Array.isArray(input?.authors) && input.authors.includes(a));
  const newBody = typeof input?.body === 'string' ? input.body : null;

  if (!SLUG.test(trip)) return json({ error: 'choose a trip' }, 400);
  if (!SLUG.test(slug) || slug.length > 80) return json({ error: 'the web address can only use a–z, 0–9 and hyphens' }, 400);
  if (!title || title.length > 200) return json({ error: 'the title must be 1–200 characters' }, 400);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) return json({ error: 'the date is not a date' }, 400);
  if (day !== null && (!Number.isInteger(day) || day < 1 || day > 999)) return json({ error: 'the day must be a whole number' }, 400);
  if (!authors.length) return json({ error: 'choose who wrote it' }, 400);
  if (newBody == null || newBody.length > MAX_BODY || !newBody.trim()) return json({ error: 'write something first' }, 400);
  let tags;
  try { tags = tagsOf(input?.tags) ?? []; } catch (e) { return json({ error: (e as Error).message }, 400); }

  const checked = checkBody(newBody);
  if (checked.problems.length) return json({ error: 'problems', problems: checked.problems }, 422);

  const store = getStore();
  const tripPaths = await store.list('src/content/trips', '.mdx');
  const tripIds = tripPaths.map((p) => p.split('/').pop()!.replace(/.mdx$/, ''));
  let tripEdit: Edit | null = null;
  if (input?.newTrip != null) {
    let t;
    try { t = validateNewTrip(input.newTrip, tripIds); } catch (e) { return json({ error: (e as Error).message }, 400); }
    if (t.id !== trip) return json({ error: 'the new trip and the entry disagree about which trip this is' }, 400);
    tripEdit = { path: `src/content/trips/${trip}.mdx`, text: newTripFile(t, input?.draft === true ? 0 : 1), baseVersion: null };
  } else if (!tripIds.includes(trip)) {
    return json({ error: 'that trip doesn’t exist' }, 400);
  }

  let photos;
  let meters: string | null;
  let location: string | null;
  let arrivedBy: string | null;
  try {
    const countries = !hasPosition(input?.location) && !hasPosition(input?.photos) ? []
      : tripEdit ? readTrip(tripEdit.text!).countries ?? [] : await countriesOf(trip);
    photos = await photoEdits(input?.photos, trip, slug, newBody, countries);
    meters = metersLine(input?.meters);
    location = locationLine(homeSafe(input?.location, { countries }));
    arrivedBy = wayLine(input?.arrivedBy);
  } catch (e) { return json({ error: (e as Error).message }, 400); }

  const head = [
    '---',
    `title: ${JSON.stringify(title)}`,
    `trip: ${JSON.stringify(trip)}`,
    `day: ${day ?? 'null'}`,
    `date: ${date}`,
    `authors: ${JSON.stringify(authors).replace(/,/g, ', ')}`,
    `tags: ${list(tags)}`,
    'people: []',
    `bethCried: ${input?.bethCried === true}`,
    ...(meters ? [`meters: ${meters}`] : []),
    ...(location ? [`location: ${location}`] : []),
    ...(arrivedBy ? [`arrivedBy: ${arrivedBy}`] : []),
    `draft: ${input?.draft === true}`,
    '---',
    '',
  ].join('\n');
  const path = `src/content/entries/${trip}/${slug}.mdx`;
  const text = joinEntry(head, newBody, checked.components);
  const n = photos.filter((e) => e.staged).length;
  const what = n ? ` (+${n} ${n === 1 ? 'photo' : 'photos'})` : '';
  const message = tripEdit
    ? `New trip ${trip}, with its first entry: “${title}”${what}`
    : `New entry ${trip}/${slug}: “${title}”${what}`;
  const res = await commit([...(tripEdit ? [tripEdit] : []), { path, text, baseVersion: null }, ...photos], message, user?.author, leftOff(photos));
  if (res.status !== 200) return res;
  return json({ ...(await res.json()), path, href: `/admin/entry/${trip}/${slug}` });
};
