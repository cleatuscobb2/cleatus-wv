/**
 * A trip's reel, as the site is built: read from src/content/reels/<trip>.json, and shown only
 * when everything it needs is there. The build has joined its videos by then
 * (scripts/join-video.ts).
 *
 * Whatever is wrong with a reel, the trip's page is the one it was without it, and the build goes
 * on, with a warning that says why. That goes for a photo hidden since the reel was made, too: an
 * entry made a draft, or a photo taken out of one, must not go on being shown at the top of the page.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import type { Loader } from 'astro/loaders';
import { cleanJpeg } from '../admin/jpeg.ts';
import { goneShot, tripMedia } from '../admin/reel-media.ts';
import { SHAPES, type Shape } from '../admin/reel.ts';
import { FsStore } from '../admin/store/fs-store.ts';
import { videoPaths } from '../admin/video-rules.ts';

export const REELS = 'src/content/reels';

/**
 * Reads the reels into their collection. Astro's own loader for a folder stops the build at a file
 * it can't make out, or that isn't the shape it should be; this one leaves that file out.
 */
export function reelsLoader(root = process.cwd()): Loader {
  const dir = resolve(root, REELS);
  return {
    name: 'reels',
    async load({ store, parseData, logger, watcher }) {
      const read = async () => {
        store.clear();
        for (const name of existsSync(dir) ? readdirSync(dir).sort() : []) {
          if (!name.endsWith('.json')) continue;
          const id = basename(name, '.json');
          try {
            store.set({ id, data: await parseData({ id, data: JSON.parse(readFileSync(join(dir, name), 'utf8')) }) });
          } catch (e) {
            logger.warn(`${REELS}/${name} can’t be made out, so the trip keeps its photo: ${(e as Error).message.split('\n')[0]}`);
          }
        }
      };
      await read();
      // On the laptop, a reel saved in the admin is there when the trip's page is next opened.
      const again = (path: string) => { if (dirname(resolve(root, path)) === dir) void read(); };
      for (const change of ['add', 'change', 'unlink'] as const) watcher?.on(change, again);
    },
  };
}

/** One cut, as the page needs it. */
export interface ShownCut { src: string; still: string; w: number; h: number }
/** `flown`: some of what is in it was made by AI, which the page has to say. */
export type ShownReel = Record<Shape, ShownCut> & { flown: boolean };
/** What the build reads of a saved reel. */
export type SavedReel = Record<Shape, { src: string; still: string }> & { shots: { src: string; join?: string }[] };

/** What a trip's page shows of its reel, or null when it has none, any part of it is missing, or a photo in it is off the site. */
export async function shownReel(trip: string, reel: SavedReel | undefined, root = process.cwd()): Promise<ShownReel | null> {
  if (!reel) return null;
  try {
    const cut = (shape: Shape): ShownCut => {
      const { src, still } = reel[shape];
      // The names a save gives them, and no other trip's: a file changed by hand can't put just anything here.
      if (!new RegExp(`^/photos/reels/${trip}/\\d{2,3}-${shape}\\.jpg$`).test(still) || src !== videoPaths(still).src) throw new Error(`its ${shape} cut isn’t in its own folder`);
      if (!existsSync(join(root, 'public', src))) throw new Error(`${src} isn’t there`);
      const { width, height } = cleanJpeg(readFileSync(join(root, 'assets', still)));
      const { w, h } = SHAPES[shape];
      if (width !== w || height !== h) throw new Error(`${still} is ${width} by ${height}`);
      return { src, still, w, h };
    };
    const shown = { tall: cut('tall'), wide: cut('wide'), flown: reel.shots.some((s) => s.join === 'fly') };
    const gone = goneShot(reel.shots, await tripMedia(new FsStore(root), trip));
    if (gone) throw new Error(`the photo of shot ${gone} isn’t among the trip’s photos any more`);
    return shown;
  } catch (e) {
    console.warn(`reel: ${trip} keeps its photo, because ${(e as Error).message}`);
    return null;
  }
}

/**
 * What is wrong with the reel on a finished page, for scripts/verify-build.ts. The page has to
 * carry the still and hold its place, and may only name the videos: one that a browser would fetch
 * as it reads the page is one every reader pays for before the page is up. `there` says whether
 * the built site has a file, and `flown` whether the reel has a flight in it, which AI made.
 */
export function reelProblems(html: string, there: (path: string) => boolean, flown = false): string[] {
  const at = html.search(/<[a-z]+\b[^>]*\sdata-reel[\s=>]/);
  if (at < 0) return [];
  const problems: string[] = [];
  const named = (attr: string) => html.slice(at).match(new RegExp(`^<[^>]*\\s${attr}="([^"]*)"`))?.[1] ?? '';
  const videos = [named('data-tall'), named('data-wide')];
  const picture = html.slice(at).match(/<picture\b[\s\S]*?<\/picture>/)?.[0] ?? '';
  const stills = [...picture.matchAll(/\s(?:src|srcset)="([^"]*)"/g)].map((m) => m[1]);
  for (const path of [...videos, ...stills]) if (!path || !there(path)) problems.push(`names a file of its reel that isn’t there: ${path || 'none'}`);
  if (stills.length !== 2) problems.push('should have two stills for its reel');
  const img = picture.match(/<img\b[^>]*>/)?.[0] ?? '';
  if (!/\sloading="eager"/.test(img) || !/\sfetchpriority="high"/.test(img)) problems.push('doesn’t fetch its reel’s still first');
  // The videos' own addresses, taken away with the two places they may be, must not be left anywhere else.
  const elsewhere = html.replace(/\sdata-(?:tall|wide)="[^"]*"/g, '');
  if (videos.some((v) => v && elsewhere.includes(v))) problems.push('would fetch its reel’s video before the page is up');
  if (flown && !/class="[^"]*\breel__made\b[^"]*"[^>]*>[^<]*\bAI\b/.test(html)) problems.push('doesn’t say that AI made some of its reel');
  return problems;
}
