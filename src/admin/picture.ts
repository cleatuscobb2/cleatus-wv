/**
 * A picture: one photograph (or a few) with a story, written whole by the admin
 * as `src/content/pictures/<slug>.mdx`.
 *
 * Everything that reads, checks and writes one lives here, free of Astro, so it
 * can be tested with node's own runner. The frontmatter is one JSON value per
 * line (valid YAML), so any text, including quotes, braces and emoji, survives.
 * The story and the updates are Markdown with no components: a component's
 * import line is written for entries' folder depth, which a picture doesn't have.
 */
import { checkBody, type Problem } from './mdx.ts';
import { line, jsonOr, list, locationLine, splitFrontmatter, type AuthorId, type Place } from './frontmatter.ts';
import { TAGS } from '../data/tags.ts';
import { PHOTO_PATH, photoExpired, type Edit } from './store/types.ts';
import { MAX_PARTS, type PictureVideo } from './video-rules.ts';
import { mediaNote, newVideo, videoFiles, type OpenReceipt } from './video-sent.ts';

/** A photograph, or a video listed as its still, with the video's own files in `video`. */
export interface PicturePhoto { src: string; w: number; h: number; caption: string; video?: PictureVideo }
export interface PictureUpdate { date: string; text: string } // date YYYY-MM-DD
export interface PictureMeta {
  title: string; date: string; authors: AuthorId[]; tags: string[];
  location: Place | null; trip: string | null;
  photos: PicturePhoto[]; updates: PictureUpdate[]; draft: boolean;
  /** Pops up by itself as the globe turns. Written only when it is on. */
  onGlobe?: true;
}

export const PICTURE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const picturePath = (slug: string) => `src/content/pictures/${slug}.mdx`;
export const photoPrefix = (slug: string) => `/photos/pictures/${slug}/`;

const MAX_SLUG = 80;
const MAX_TITLE = 200;
const MAX_STORY = 200_000;
const MAX_PHOTOS = 60;
const MAX_CAPTION = 300;
const MAX_UPDATES = 50;
const MAX_UPDATE = 20_000;
const MAX_SIDE = 4000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A request the server refuses (400). */
export class PictureError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PictureError';
  }
}

/** JSON on one line. U+2028/2029 are escaped too: a regex `$` treats them as line ends. */
const json = (v: unknown) => JSON.stringify(v).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

export function pictureText(meta: PictureMeta, body: string): string {
  return [
    '---',
    `title: ${json(meta.title)}`,
    `date: ${meta.date}`,
    `authors: ${list(meta.authors)}`,
    `tags: ${list(meta.tags)}`,
    ...(meta.location ? [`location: ${json(meta.location)}`] : []),
    ...(meta.trip ? [`trip: ${json(meta.trip)}`] : []),
    ...(meta.onGlobe ? ['onGlobe: true'] : []),
    `photos: ${json(meta.photos)}`,
    `updates: ${json(meta.updates)}`,
    `draft: ${meta.draft}`,
    '---',
    '',
    body,
  ].join('\n');
}

export function readPicture(text: string): { meta: PictureMeta; body: string } {
  let split;
  try { split = splitFrontmatter(text); } catch (e) { throw new PictureError((e as Error).message); }
  const { head, rest } = split;
  const need = <T>(key: string, ok: (v: unknown) => boolean): T => {
    const raw = line(head, key);
    if (raw == null) throw new PictureError(`no \`${key}:\` line`);
    const v = jsonOr<unknown>(raw, undefined);
    if (!ok(v)) throw new PictureError(`\`${key}:\` isn't what a picture expects`);
    return v as T;
  };
  const optional = <T>(key: string, ok: (v: unknown) => boolean): T | null => (line(head, key) == null ? null : need<T>(key, ok));
  const strings = (v: unknown) => Array.isArray(v) && v.every((x) => typeof x === 'string');

  const date = line(head, 'date');
  if (!date || !DATE.test(date)) throw new PictureError('no valid `date:` line');
  const draft = line(head, 'draft');
  if (draft !== 'true' && draft !== 'false') throw new PictureError('no valid `draft:` line');
  const onGlobe = line(head, 'onGlobe');
  if (onGlobe != null && onGlobe !== 'true' && onGlobe !== 'false') throw new PictureError('`onGlobe:` must be true or false');
  if (!rest.startsWith('\n---\n\n')) throw new PictureError('the body should follow the frontmatter after a blank line');

  return {
    meta: {
      title: need<string>('title', (v) => typeof v === 'string'),
      date,
      authors: need<AuthorId[]>('authors', strings),
      tags: need<string[]>('tags', strings),
      location: optional<Place>('location', (v) => typeof v === 'object' && v != null),
      trip: optional<string>('trip', (v) => typeof v === 'string'),
      photos: need<PicturePhoto[]>('photos', Array.isArray),
      updates: need<PictureUpdate[]>('updates', Array.isArray),
      draft: draft === 'true',
      ...(onGlobe === 'true' ? { onGlobe: true as const } : {}),
    },
    body: rest.slice('\n---\n\n'.length),
  };
}

const realDate = (s: unknown): s is string => {
  if (typeof s !== 'string' || !DATE.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
};

const NO_COMPONENTS: Problem = { line: null, message: 'Pictures take plain text — add photos and video with Add photos or video' };

/** Markdown checked as the entries' editor checks it, plus: no components at all. */
function checkText(text: string, label: string): Problem[] {
  const checked = checkBody(text);
  const problems = label ? checked.problems.map((p) => ({ ...p, message: `${label}: ${p.message}` })) : [...checked.problems];
  if (checked.components.length) problems.push(label ? { ...NO_COMPONENTS, message: `${label}: ${NO_COMPONENTS.message}` } : NO_COMPONENTS);
  return problems;
}

/**
 * Everything the page sent, checked against the schema's own rules. A bad
 * request throws `PictureError`; Markdown that wouldn't build comes back as
 * `problems`, for the editor to show.
 */
export function checkPicture(raw: unknown, ctx: { slug: string; tripIds: string[] }): { meta: PictureMeta; body: string; problems: Problem[] } {
  const fail = (m: string): never => { throw new PictureError(m); };
  if (typeof ctx.slug !== 'string' || !ctx.slug || ctx.slug.length > MAX_SLUG || !PICTURE_SLUG.test(ctx.slug)) {
    fail('the web address can only use a–z, 0–9 and hyphens');
  }
  if (ctx.slug === 'new') fail('“new” is kept for the new-picture page; pick another web address');
  const r = (raw ?? {}) as Record<string, unknown>;

  if (r.draft !== undefined && r.draft !== true && r.draft !== false) fail('draft must be true or false');
  const draft = r.draft === true;
  if (r.onGlobe !== undefined && r.onGlobe !== true && r.onGlobe !== false) fail('onGlobe must be true or false');

  const title = String(r.title ?? '').replace(/\s+/g, ' ').trim();
  if (!title || title.length > MAX_TITLE) fail(`the title must be 1–${MAX_TITLE} characters`);

  if (!realDate(r.date)) fail('the date is not a date');
  const date = r.date as string;

  if (!Array.isArray(r.authors) || !r.authors.every((a) => a === 'andy' || a === 'beth')) fail('authors must be andy and/or beth');
  const authors = (['andy', 'beth'] as const).filter((a) => (r.authors as unknown[]).includes(a));
  if (!authors.length) fail('choose who made it');

  const vocab = TAGS as readonly string[];
  if (r.tags != null && (!Array.isArray(r.tags) || !r.tags.every((t) => vocab.includes(t as string)))) fail('tags must come from src/data/tags.ts');
  const tags = vocab.filter((t) => ((r.tags ?? []) as unknown[]).includes(t));

  let location: Place | null = null;
  try {
    const l = locationLine(r.location); // the home check needs the stored file and the trip: api/picture.ts does it
    location = l ? (JSON.parse(l) as Place) : null;
  } catch (e) { fail((e as Error).message); }

  const trip = r.trip == null || r.trip === '' ? null : String(r.trip);
  if (trip != null && !ctx.tripIds.includes(trip)) fail('that trip doesn’t exist');

  if (!Array.isArray(r.photos) || r.photos.length < 1 || r.photos.length > MAX_PHOTOS) fail(`a picture needs 1–${MAX_PHOTOS} photos`);
  const srcRe = new RegExp(`^${photoPrefix(ctx.slug)}\\d{2,3}-[a-z0-9][a-z0-9-]*\\.jpg$`);
  const seen = new Set<string>();
  const photos = (r.photos as Record<string, unknown>[]).map((p): PicturePhoto => {
    const src = String(p?.src ?? '');
    if (!srcRe.test(src)) fail(`a photograph is outside this picture's folder: ${src.slice(0, 80)}`);
    if (seen.has(src)) fail(`a photograph is listed twice: ${src}`);
    seen.add(src);
    const side = (v: unknown) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= MAX_SIDE ? (v as number) : fail(`a photograph's size must be 1–${MAX_SIDE} pixels`));
    const caption = p?.caption == null ? '' : p.caption;
    if (typeof caption !== 'string' || caption.length > MAX_CAPTION) fail(`a caption can be at most ${MAX_CAPTION} characters`);
    return { src, w: side(p.w), h: side(p.h), caption: caption as string };
  });

  if (r.updates != null && (!Array.isArray(r.updates) || r.updates.length > MAX_UPDATES)) fail(`at most ${MAX_UPDATES} updates`);
  const updates = ((r.updates ?? []) as Record<string, unknown>[])
    .map((u): PictureUpdate => {
      if (!realDate(u?.date)) fail('an update’s date is not a date');
      if (typeof u.text !== 'string' || !u.text.trim()) fail('an update needs some text');
      if ((u.text as string).length > MAX_UPDATE) fail(`an update can be at most ${MAX_UPDATE} characters`);
      return { date: u.date as string, text: u.text as string };
    })
    .sort((a, b) => a.date.localeCompare(b.date)); // stable: same-day updates keep their order

  if (typeof r.body !== 'string' || r.body.length > MAX_STORY) fail('expected a story of at most 200 000 characters');
  const body = r.body as string;

  const problems = [
    ...checkText(body, ''),
    ...updates.flatMap((u, i) => checkText(u.text, `Update ${i + 1}`)),
  ];

  const meta: PictureMeta = { title, date, authors, tags, location, trip, photos, updates, draft, ...(r.onGlobe === true ? { onGlobe: true as const } : {}) };
  return { meta, body, problems };
}

/**
 * The number for the next photo file: one past the highest taken, counting both
 * the list and what's on disk (a photo removed from the list still has its file).
 */
export function nextPhotoNumber(photos: PicturePhoto[], filesOnDisk: string[]): number {
  let top = 0;
  for (const f of [...photos.map((p) => p.src), ...filesOnDisk]) {
    const n = f.split('/').pop()!.match(/^(\d{2,3})-/);
    if (n) top = Math.max(top, Number(n[1]));
  }
  return top + 1;
}

/** The files a save adds and removes for its videos, beside the picture's own file. */
export interface VideoFiles {
  added: { path: string; token: string }[];
  removed: string[];
  /** How many videos those are, for the commit message. */
  videosAdded: number;
  videosRemoved: number;
}

/**
 * Settles which of the picture's items are videos, and what that means for the files.
 *
 * A video already in the picture stays exactly as its file has it, whatever the page says. A
 * new one is only what the server's own receipts say it is (video-sent.ts).
 *
 * @param sent the photos as the page sent them, in the order of `photos` (checkPicture's)
 * @param was the photos the stored file has; empty for a new picture
 */
export function settleVideos(a: {
  photos: PicturePhoto[]; sent: unknown; was: PicturePhoto[];
  staged: { src: string }[]; open: OpenReceipt;
}): { photos: PicturePhoto[]; files: VideoFiles } {
  const stored = new Map(a.was.map((p) => [p.src, p]));
  const files: VideoFiles = { added: [], removed: [], videosAdded: 0, videosRemoved: 0 };

  const photos = a.photos.map((p, i): PicturePhoto => {
    const { video: _, ...photo } = p;
    const before = stored.get(p.src);
    if (before?.video) return { ...photo, video: before.video };
    const video = (Array.isArray(a.sent) ? (a.sent[i] as { video?: unknown } | null) : null)?.video;
    if (video == null) return photo;

    if (before) throw new PictureError('a photo already in the picture can’t become a video — add the video as a new one');
    if (!a.staged.some((s) => s.src === p.src)) throw new PictureError('a video came without its still picture — add it again');
    const made = newVideo(p.src, video, a.open);
    if (typeof made === 'string') throw new PictureError(made);
    files.added.push(...made.files);
    files.videosAdded++;
    return { ...photo, video: made.video };
  });

  // Taken off the list: its files go too.
  const listed = new Set(photos.map((p) => p.src));
  for (const p of a.was) {
    if (!p.video || listed.has(p.src)) continue;
    files.removed.push(...videoFiles(p.src, Math.min(MAX_PARTS, Math.max(1, Math.trunc(Number(p.video.parts)) || MAX_PARTS))));
    files.videosRemoved++;
  }
  return { photos, files };
}

/** The edits that save a picture, in one commit. Doesn't call the store. */
export function pictureEdits(a: {
  slug: string; meta: PictureMeta; body: string;
  current: { text: string; version: string } | null; // null = new picture
  version: string | null; // what the editor loaded
  staged: { src: string; token: string }[]; // `token` is the upload's receipt, as the page handed it back
  /** Reads a photograph's receipt and gives the store's own token, or null; passed in, like settleVideos' `open`. */
  openPhoto: (receipt: unknown) => string | null;
  videos?: VideoFiles; // from settleVideos
}): { edits: Edit[]; message: string } | { conflict: true } {
  if (a.current && a.version !== a.current.version) return { conflict: true };

  // Uploaded, then removed from the picture: leave it out.
  const listed = new Set(a.meta.photos.map((p) => p.src));
  const taken = new Set<string>();
  const photos: Edit[] = [];
  for (const s of a.staged) {
    if (!listed.has(s.src) || taken.has(s.src)) continue;
    taken.add(s.src);
    const path = `assets${s.src}`;
    if (!PHOTO_PATH.test(path) || !s.src.startsWith(photoPrefix(a.slug))) throw new PictureError(`not a photo path: ${s.src}`);
    const held = a.openPhoto(s.token);
    if (!held) throw new PictureError(photoExpired(s.src));
    photos.push({ path, staged: held, baseVersion: null });
  }

  const text = pictureText(a.meta, a.body);
  const same = a.current != null && text === a.current.text;
  const v = a.videos ?? { added: [], removed: [], videosAdded: 0, videosRemoved: 0 };
  // Each new video has a still among the uploads.
  const what = mediaNote(photos.length - v.videosAdded, v.videosAdded, v.videosRemoved);
  return {
    edits: [
      ...(same ? [] : [{ path: picturePath(a.slug), text, baseVersion: a.current?.version ?? null }]),
      ...photos,
      ...v.added.map((f): Edit => ({ path: f.path, staged: f.token, baseVersion: null })),
      ...v.removed.map((path): Edit => ({ path, remove: true, baseVersion: null })),
    ],
    message: `${a.current ? 'Edit' : 'New'} picture ${a.slug}: “${a.meta.title}”${what}`,
  };
}
