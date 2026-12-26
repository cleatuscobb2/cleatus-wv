/**
 * Joins the full videos the site serves from the parts they are kept in.
 *
 *   npm run videos
 *
 * A full video is too big to send in one request, so it is uploaded and committed in parts:
 * assets/video/pictures/<slug>/NN-name.mp4.p01, .p02 and so on. This writes each one whole to
 * public/video/pictures/<slug>/NN-name.mp4 (generated, not committed), where /video/… serves
 * it, and removes any whose parts are gone. The parts are never touched.
 *
 * Each joined file is checked once more (src/admin/mp4.ts) before it is written: the parts
 * after the first were taken on their size alone. A video that doesn't pass is skipped with a
 * warning. Nothing here ever fails a build; a missing video is better than a missing site.
 *
 * The laptop's own admin calls joinVideos after a save that adds or removes a video.
 */
import { mkdir, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkWhole } from '../src/admin/mp4.ts';

/** One full video and its parts in order, as paths from assets/video. `complete` is false when a number is missing. */
export interface PartGroup { video: string; parts: string[]; complete: boolean }

/** Sorts a list of files into videos. Anything not named as a part is left out. */
export function groupParts(files: string[]): PartGroup[] {
  const found = new Map<string, Map<number, string>>();
  for (const f of files) {
    const m = f.match(/^(.+\.mp4)\.p(\d{2})$/);
    if (!m) continue;
    if (!found.has(m[1])) found.set(m[1], new Map());
    found.get(m[1])!.set(Number(m[2]), f);
  }
  return [...found].sort(([a], [b]) => (a < b ? -1 : 1)).map(([video, parts]) => {
    const numbers = [...parts.keys()].sort((a, b) => a - b);
    return { video, parts: numbers.map((n) => parts.get(n)!), complete: numbers.every((n, i) => n === i + 1) };
  });
}

/** Every file under `dir`, with forward slashes; none when there is no such folder. */
async function filesUnder(dir: string, rel = ''): Promise<string[]> {
  const found = await readdir(join(dir, rel), { withFileTypes: true }).catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'ENOENT') return [];
    throw e;
  });
  const out: string[] = [];
  for (const d of found) {
    const next = rel ? `${rel}/${d.name}` : d.name;
    if (d.isDirectory()) out.push(...(await filesUnder(dir, next)));
    else if (d.isFile()) out.push(next);
  }
  return out;
}

export interface Joined { videos: number; made: number; removed: number; skipped: string[] }

export async function joinVideos(root: string, warn: (message: string) => void = console.warn): Promise<Joined> {
  const from = join(root, 'assets/video');
  const to = join(root, 'public/video');
  const out: Joined = { videos: 0, made: 0, removed: 0, skipped: [] };
  const good = new Set<string>();

  for (const g of groupParts(await filesUnder(from))) {
    try {
      if (!g.complete) throw new Error('a part is missing');
      let length = 0;
      for (const p of g.parts) length += (await stat(join(from, p))).size;
      const file = join(to, g.video);
      const there = await stat(file).catch(() => null);
      // A video's parts are written once and never changed, so the right length means the right file.
      if (there?.size !== length) {
        const whole = new Uint8Array(length);
        let at = 0;
        for (const p of g.parts) { const b = await readFile(join(from, p)); whole.set(b, at); at += b.length; }
        checkWhole(whole);
        await mkdir(dirname(file), { recursive: true });
        // Written beside its place and moved in, so a half-written file is never served.
        const half = `${file}.${process.pid}.tmp`;
        try {
          await writeFile(half, whole);
          await rename(half, file);
        } catch (e) {
          await rm(half, { force: true });
          throw e;
        }
        out.made++;
      }
      good.add(g.video);
      out.videos++;
    } catch (e) {
      out.skipped.push(g.video);
      warn(`videos: skipped ${g.video} (${(e as Error).message})`);
    }
  }

  // Whatever is left was joined from parts that have since gone, or changed for the worse.
  for (const f of await filesUnder(to)) {
    if (good.has(f) || !f.endsWith('.mp4')) continue;
    try {
      await rm(join(to, f), { force: true });
      out.removed++;
      await rmdir(dirname(join(to, f))).catch(() => {}); // only goes when it is empty
    } catch (e) {
      warn(`videos: couldn't remove ${f} (${(e as Error).message})`);
    }
  }
  return out;
}

const HERE = fileURLToPath(import.meta.url);
if (process.argv[1] && resolve(process.argv[1]) === HERE) {
  try {
    const { videos, made, removed, skipped } = await joinVideos(resolve(dirname(HERE), '..'));
    console.log(`videos: ${videos} joined, ${made} new${removed ? `, ${removed} removed` : ''}${skipped.length ? `, ${skipped.length} skipped` : ''}`);
  } catch (e) {
    console.warn(`videos: none joined (${(e as Error).message})`);
  }
}
