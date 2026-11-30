/**
 * Bring posts from the old Blogger blog into the archive as entries.
 *
 *   node --experimental-strip-types scripts/import-blogger.ts assets/blogger/<trip>.json [--force]
 *
 * convert.ts built the archive from the Squarespace export, and Squarespace never
 * had every post: the December 2012 trip through Guatemala, Honduras, Nicaragua and
 * Costa Rica was only ever on Blogger. This takes a bundle of those posts — the
 * Blogger HTML kept verbatim for provenance, plus the date, place, tags and
 * meters decided for each — and writes them the way convert.ts wrote the rest:
 * the same HTML → MDX conversion, the same frontmatter, photos in assets/photos.
 *
 * Photos are fetched from Blogger at full size (/s0/), shrunk to the archive's
 * 2500px ceiling, and set back where they sat in the post. Their capture date is
 * kept; there is no GPS in them to strip.
 *
 * It won't overwrite an entry that already exists (someone may have edited it in
 * /admin since) unless --force is given.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { convert, decodeEntities, plainText } from './html-to-mdx.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const MAX_PX = 2500;

interface Post {
  /** The Blogger post id and URL, kept as provenance. */
  id: string;
  url: string;
  slug: string;
  title: string;
  html: string;
  author: 'andy' | 'beth';
  date: string;
  place: { name: string; lat: number; lng: number } | null;
  tags: string[];
  meters: Record<string, number>;
  bethCried: boolean;
}
interface Bundle { trip: string; posts: Post[] }

const file = process.argv[2];
const force = process.argv.includes('--force');
if (!file) {
  console.error('Usage: node --experimental-strip-types scripts/import-blogger.ts assets/blogger/<trip>.json [--force]');
  process.exit(1);
}
const bundle: Bundle = JSON.parse(await readFile(resolve(ROOT, file), 'utf8'));

const yaml = (v: unknown) => JSON.stringify(v);
/** Blogger serves any size from the same address; /s0/ is the original upload. */
const fullSize = (src: string) => src.replace(/\/s\d+(-[a-z]+)?\//, '/s0/').replace(/=s\d+(-[a-z]+)?$/, '=s0');

let written = 0;
let skipped = 0;
let photos = 0;
for (const p of bundle.posts) {
  const rel = `src/content/entries/${bundle.trip}/${p.slug}.mdx`;
  if (existsSync(join(ROOT, rel)) && !force) {
    console.log(`skip  ${rel} (exists; --force to replace)`);
    skipped++;
    continue;
  }

  const { mdx, images } = convert(p.html);
  // The same fidelity check convert.ts runs: every character of the post survives.
  if (plainText(p.html).replace(/\s+/g, '') !== plainText(mdx).replace(/\s+/g, '')) {
    console.warn(`note  ${p.slug}: text differs slightly from the Blogger HTML after conversion — check it`);
  }

  // Photos go back after the paragraph they followed.
  const blocks = mdx.split(/\n{2,}/);
  const after = new Map<number, string[]>();
  let n = 0;
  for (const img of images) {
    n++;
    const url = fullSize(decodeEntities(img.src));
    const res = await fetch(url, { headers: { 'User-Agent': 'cleatus-wv-archive/1.0' } });
    if (!res.ok) {
      console.warn(`note  ${p.slug}: photo ${n} not fetched (${res.status}) ${url.slice(0, 80)}`);
      continue;
    }
    const name = `${String(n).padStart(2, '0')}-blogger-image.jpg`;
    const out = join(ROOT, 'assets/photos', bundle.trip, p.slug, name);
    await mkdir(dirname(out), { recursive: true });
    await sharp(Buffer.from(await res.arrayBuffer()))
      .rotate()
      .resize({ width: MAX_PX, height: MAX_PX, fit: 'inside', withoutEnlargement: true })
      .keepExif()
      .jpeg({ quality: 86, mozjpeg: true })
      .toFile(out);
    const at = Math.min(img.afterBlock, blocks.length);
    const alt = img.alt ? ` alt=${yaml(img.alt)}` : '';
    after.set(at, [...(after.get(at) ?? []), `<Photo src="/photos/${bundle.trip}/${p.slug}/${name}"${alt} />`]);
    photos++;
  }
  const body: string[] = [];
  for (let i = 0; i <= blocks.length; i++) {
    body.push(...(after.get(i) ?? []));
    if (i < blocks.length) body.push(blocks[i]);
  }

  const fm = [
    '---',
    `title: ${yaml(decodeEntities(p.title))}`,
    `trip: ${yaml(bundle.trip)}`,
    'day: null',
    `date: ${p.date}`,
    `authors: [${yaml(p.author)}]`,
    `tags: ${yaml(p.tags)}`,
    'people: []',
    `bethCried: ${p.bethCried}`,
    `meters: ${yaml(p.meters)}`,
    p.place ? `location: ${yaml(p.place)}` : '',
    'draft: false',
    '# provenance — do not edit',
    `sourceUrl: ${yaml(p.url)}`,
    `sourceId: ${yaml(p.id)}`,
    '---',
  ].filter(Boolean).join('\n');
  const head = after.size ? "import Photo from '../../../components/Photo.astro';\n\n" : '';
  await mkdir(dirname(join(ROOT, rel)), { recursive: true });
  await writeFile(join(ROOT, rel), `${fm}\n\n${head}${body.join('\n\n')}\n`);
  console.log(`wrote ${rel}${images.length ? ` (${images.length} photos)` : ''}`);
  written++;
}
console.log(`\n${written} written, ${skipped} skipped, ${photos} photos`);
