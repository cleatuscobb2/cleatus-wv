/**
 * A small copy of every photograph in the trips' folders, for choosing from in the admin.
 *
 *   node --experimental-strip-types scripts/thumbs.ts
 *
 * The reel's chooser puts a whole trip's photographs on one screen, and it is mostly used on a
 * phone far from home: at full size a few rows of them can be 30 MB. Each copy is about 12 KB and
 * goes in public/thumbs/ (generated, not committed) at the photograph's own address (`thumbOf`
 * in src/admin/thumb.ts). One that isn't there is no matter: the page shows the photograph itself.
 *
 * The copies are also put by in node_modules/.cache, which Vercel keeps from one build to the
 * next, so a build only makes the ones that are new.
 */
import { copyFile, mkdir, readdir, rename, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { THUMB_SIDE, thumbOf } from '../src/admin/thumb.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PHOTOS = join(ROOT, 'assets/photos');
const KEPT = join(ROOT, 'node_modules/.cache/cleatus-thumbs');
const SHOWS = /\.(jpe?g|png|webp|gif)$/i;
/** Instagram's own photographs are small already, and a reel's stills are not chosen from. */
const NOT = new Set(['instagram', 'reels']);

const found: string[] = [];
for (const trip of await readdir(PHOTOS, { withFileTypes: true })) {
  if (!trip.isDirectory() || NOT.has(trip.name)) continue;
  for (const f of await readdir(join(PHOTOS, trip.name), { withFileTypes: true, recursive: true })) {
    if (f.isFile() && SHOWS.test(f.name)) found.push(join(f.parentPath, f.name).slice(PHOTOS.length).replaceAll('\\', '/'));
  }
}

await mkdir(KEPT, { recursive: true });
let made = 0;
let next = 0;
const skipped: string[] = [];
async function work() {
  while (next < found.length) {
    const src = `/photos${found[next++]}`;
    const file = join(ROOT, 'assets', src);
    const out = join(ROOT, 'public', thumbOf(src));
    try {
      const { size } = await stat(file);
      const kept = join(KEPT, `${createHash('sha1').update(`${src}|${size}|${THUMB_SIDE}`).digest('hex')}.webp`);
      if (!existsSync(kept)) {
        // Under another name until it is whole, so a build stopped part-way leaves no half a picture.
        await sharp(file).rotate().resize({ width: THUMB_SIDE, height: THUMB_SIDE, fit: 'outside', withoutEnlargement: true }).webp({ quality: 60 }).toFile(`${kept}.part`);
        await rename(`${kept}.part`, kept);
        made++;
      }
      await mkdir(dirname(out), { recursive: true });
      await copyFile(kept, out);
    } catch {
      skipped.push(src); // not a picture sharp can read: the page uses the photograph itself
    }
  }
}
await Promise.all(Array.from({ length: Math.min(4, availableParallelism()) }, work));
console.log(`thumbs: ${found.length - skipped.length} photographs, ${made} new${skipped.length ? `; ${skipped.length} couldn't be read` : ''}`);
