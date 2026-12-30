/**
 * Joins the full videos the site serves from the parts they are kept in.
 *
 *   npm run videos
 *
 * A full video is too big to send in one request, so it is uploaded and committed in parts:
 * assets/video/pictures/<slug>/NN-name.mp4.p01, .p02 and so on (<trip>/<entry> in place of
 * pictures/<slug> for a video in an entry, reels/<trip> for a trip's reel). This writes each one
 * whole to the same path under public/video, without the .pNN (generated, not committed), where
 * /video/… serves it, and removes any whose parts are gone. The parts are never touched.
 *
 * Each video is put together and checked again (src/admin/mp4.ts) on every run, since the parts
 * after the first were hardly looked at when they came in. One that doesn't pass is skipped with a
 * warning, and any joined file of it is removed. Nothing here ever fails a build; a missing video is better than a missing site.
 *
 * The laptop's own admin calls joinVideos after a save that adds or removes a video.
 */
import { lstat, mkdir, readdir, readFile, rename, rm, rmdir, stat, writeFile } from 'node:fs/promises';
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
  if (await isLink(to)) {
    warn('videos: public/video is a link to another folder, so nothing in it was touched');
    return out;
  }
  await clearHalves(to, warn);
  const good = new Set<string>();

  for (const g of groupParts(await filesUnder(from))) {
    try {
      if (!g.complete) throw new Error('a part is missing');
      if (await throughLink(to, g.video)) throw new Error('its folder is a link to somewhere else');
      // Put together and checked every time. The file already there may be the right length and still
      // not be this video, and it is what the site would serve.
      const whole = Buffer.concat(await Promise.all(g.parts.map((p) => readFile(join(from, p)))));
      checkWhole(whole);
      const file = join(to, g.video);
      if (!(await holds(file, whole))) {
        await put(file, whole);
        out.made++;
      }
      good.add(g.video);
      out.videos++;
    } catch (e) {
      out.skipped.push(g.video);
      warn(`videos: skipped ${g.video} (${(e as Error).message})`);
    }
  }

  // Whatever is left was joined from parts that have since gone, or that don't pass.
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

/** Whether `path` is a link (or, on Windows, a junction) and not a folder or file of its own. */
const isLink = (path: string) => lstat(path).then((s) => s.isSymbolicLink(), () => false);

/** Whether any folder on the way from `to` down to `file`, or the file itself, is a link. */
async function throughLink(to: string, file: string): Promise<boolean> {
  const names = file.split('/');
  for (let i = 1; i <= names.length; i++) if (await isLink(join(to, ...names.slice(0, i)))) return true;
  return false;
}

/** Whether `file` is there and holds exactly `bytes`. */
const holds = (file: string, bytes: Buffer) => readFile(file).then((there) => there.equals(bytes), () => false);

let written = 0;

/** Written beside its place and moved in, so a half-written file is never served. */
async function put(file: string, bytes: Buffer): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const half = `${file}.${process.pid}-${++written}.tmp`;
  try {
    await writeFile(half, bytes);
    await rename(half, file);
  } catch (e) {
    await rm(half, { force: true });
    // Two runs at once (a build beside the laptop's admin) can get in each other's way: fine, if the other one put it there.
    if (!(await holds(file, bytes))) throw e;
  }
}

const HOUR = 3_600_000;

/** Removes the half-written files of a run that was stopped, leaving alone any that another run is still writing. */
async function clearHalves(to: string, warn: (message: string) => void): Promise<void> {
  for (const f of await filesUnder(to)) {
    const m = f.match(/\.mp4\.(\d+)(?:-\d+)?\.tmp$/);
    if (!m) continue;
    try {
      const { mtimeMs } = await stat(join(to, f));
      // The number is the program that was writing it. After an hour it is some other program with the same number.
      if (running(Number(m[1])) && Date.now() - mtimeMs < HOUR) continue;
      await rm(join(to, f), { force: true });
    } catch (e) {
      warn(`videos: couldn't remove ${f} (${(e as Error).message})`);
    }
  }
}

function running(pid: number): boolean {
  try {
    process.kill(pid, 0); // signal 0 stops nothing: it only asks whether the program is there
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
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
