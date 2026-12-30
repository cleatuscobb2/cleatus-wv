/**
 * What a trip has that its reel can be made from, and where a reel's own files go.
 *
 * The editor offers what `tripMedia` finds, and a save is held to the same list, read afresh: a
 * reel is only ever made of what the site already shows of that trip.
 */
import type { ContentStore } from './store/types.ts';
import { readMeta } from './frontmatter.ts';
import { readPicture } from './picture.ts';
import { isShowableImage, photosIn } from './trip-edit.ts';
import { videoPaths } from './video-rules.ts';
import { mediaIn } from '../lib/entry-media.ts';
import type { ReelMedia, Shape } from './reel.ts';

/** The folders a trip's reels keep to, and no other trip's. `trip` must be a trip's own id: the callers check. */
export const reelPath = (trip: string) => `src/content/reels/${trip}.json`;
export const stillFolder = (trip: string) => `assets/photos/reels/${trip}`;
export const videoFolder = (trip: string) => `assets/video/reels/${trip}`;
/** One cut's still, as the site serves it. The cut's other addresses follow from it (`videoPaths`). */
export const cutStill = (trip: string, number: number, shape: Shape) => `/photos/reels/${trip}/${String(number).padStart(2, '0')}-${shape}.jpg`;

/** The number for the next save's files, from the names in both folders. Stills are never deleted, so no number comes round again. */
export function nextCut(names: string[]): number {
  return Math.max(0, ...names.map((n) => Number(n.match(/^(\d{2,3})-/)?.[1] ?? 0))) + 1;
}

/** Files under a folder of content; none when the folder isn't there (the laptop's store throws for that). */
export async function under(store: ContentStore, dir: string, ext: string): Promise<string[]> {
  try { return await store.list(dir, ext); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw e;
  }
}

interface Post { trip?: string; entry?: string; date?: string; place?: string; media?: { src?: string; poster?: string; video?: boolean }[] }

/**
 * Every photo and video of a trip: its entries' in the order the trip was travelled, then its
 * pictures', then its Instagram posts'. A post shown on an entry's page comes with that entry.
 * A draft's are left out: a reel is suggested before anybody has chosen anything, and must not be
 * what first shows them. So are HEIC and the like, since most browsers can't draw them.
 */
export async function tripMedia(store: ContentStore, trip: string): Promise<ReelMedia[]> {
  // One folder at a time: the hosted store forgets what it holds if the site changes between two.
  const entryPaths = (await under(store, 'src/content/entries', '.mdx')).filter((p) => p.startsWith(`src/content/entries/${trip}/`));
  const entries = (await Promise.all(entryPaths.map(async (path) => {
    const { text } = await store.read(path);
    // One that can't be made out has no photos to offer, and must not take the rest with it.
    try { return [{ slug: path.split('/').pop()!.replace(/\.mdx$/, ''), text, ...readMeta(text) }]; } catch { return []; }
  }))).flat().filter((e) => !e.draft);
  // As the trip's page has them (chronological, src/lib/entries.ts).
  entries.sort((a, b) => (a.day != null && b.day != null ? a.day - b.day : a.date.localeCompare(b.date)));

  const pictures = (await Promise.all((await under(store, 'src/content/pictures', '.mdx')).map(async (path) => {
    const { text } = await store.read(path);
    try { return [readPicture(text).meta]; } catch { return []; }
  }))).flat().filter((p) => p.trip === trip && !p.draft).sort((a, b) => a.date.localeCompare(b.date));

  const posts = (await postsOf(store)).filter((p) => p.trip === trip).sort((a, b) => String(a.date).localeCompare(String(b.date)));

  const found: ReelMedia[] = [];
  const add = (one: ReelMedia) => { if (isShowableImage(one.src)) found.push(one); };
  const addPost = (p: Post, about: Pick<ReelMedia, 'from' | 'title'>) => {
    for (const m of p.media ?? []) {
      const src = m.video ? m.poster : m.src;
      if (src) add({ src, ...(m.video && m.src ? { video: m.src } : {}), ...about, day: String(p.date ?? ''), place: String(p.place ?? '') });
    }
  };

  for (const e of entries) {
    const about = { from: e.slug, title: e.title, day: e.date.slice(0, 10), place: e.location?.name ?? '' };
    const videos = new Set(mediaIn(e.text).filter((m) => m.kind === 'Video').map((m) => m.src));
    // photosIn reads every kind of line, the pairs and the strips among them; a video is there as its still.
    for (const src of photosIn(e.text)) add({ src, ...(videos.has(src) ? { video: videoPaths(src).src } : {}), ...about });
    for (const p of posts) if (p.entry === e.slug) addPost(p, { from: e.slug, title: e.title });
  }
  for (const p of pictures) {
    for (const x of p.photos) {
      add({ src: x.src, ...(x.video ? { video: x.video.src } : {}), from: 'pictures', title: p.title, day: p.date.slice(0, 10), place: p.location?.name ?? '' });
    }
  }
  const slugs = new Set(entries.map((e) => e.slug));
  for (const p of posts) if (!p.entry || !slugs.has(p.entry)) addPost(p, { from: 'instagram', title: 'Instagram' });

  return playable(store, once(found));
}

/** The first shot (from 1) whose photo is off the site, 0 when there is none: a page doesn't show a reel that has one (src/lib/reel.ts). */
export const goneShot = (shots: readonly { src: string }[], media: readonly ReelMedia[]): number => shots.findIndex((s) => !media.some((m) => m.src === s.src)) + 1;

async function postsOf(store: ContentStore): Promise<Post[]> {
  const path = 'src/content/instagram/posts.json';
  if (!(await under(store, 'src/content/instagram', '.json')).includes(path)) return [];
  const { text } = await store.read(path);
  try {
    const posts = JSON.parse(text);
    return Array.isArray(posts) ? posts : [];
  } catch { return []; }
}

/** Each photograph once, where it first comes. One that is a video anywhere in the trip is a video. */
function once(media: ReelMedia[]): ReelMedia[] {
  const kept = new Map<string, ReelMedia>();
  for (const m of media) {
    const before = kept.get(m.src);
    if (!before) kept.set(m.src, m);
    else if (m.video && !before.video) kept.set(m.src, { ...before, video: m.video });
  }
  return [...kept.values()];
}

/**
 * A video whose parts have been taken off the site is only its still, which is how an entry's own
 * page shows it (src/lib/entry-video.ts). An Instagram video is one whole file, published with
 * the line that names it, so there are no parts to look for.
 */
async function playable(store: ContentStore, media: ReelMedia[]): Promise<ReelMedia[]> {
  const first = (m: ReelMedia) => videoPaths(m.src).partFile(1);
  const folder = (path: string) => path.slice(0, path.lastIndexOf('/'));
  const ours = (m: ReelMedia) => m.video?.startsWith('/video/');
  const there = new Set<string>();
  await Promise.all([...new Set(media.filter(ours).map((m) => folder(first(m))))].map(async (dir) => {
    for (const name of await store.listDir(dir)) there.add(`${dir}/${name}`);
  }));
  return media.map((m) => {
    if (!ours(m) || there.has(first(m))) return m;
    const { video: _, ...still } = m;
    return still;
  });
}
