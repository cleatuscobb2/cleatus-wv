/**
 * Reading pictures for the public pages (/pictures/, the map, tags, the home
 * reel, trip pages). Loads under plain node for the tests: types only from
 * astro:content, and never src/lib/entries.ts, which imports it as a value.
 */
import type { CollectionEntry } from 'astro:content';
import { checkBody, renderPreview } from '../admin/mdx.ts';
import { cover } from './covers.ts';
import { countryOf } from './country-at.ts';
import { COUNTRY_NAMES } from '../data/trip-meta.ts';

export type Picture = CollectionEntry<'pictures'>;

/** Drafts out, newest date first (ties by id, so the order is stable). */
export const published = (all: Picture[]): Picture[] =>
  all
    .filter((p) => !p.data.draft)
    .sort((a, b) => +b.data.date - +a.data.date || a.id.localeCompare(b.id));

export const pictureHref = (p: Picture): string => `/pictures/${p.id}/`;

/** The picture's first photograph at card size. */
export const pictureCover = (p: Picture): string => cover(p.data.photos[0].src);

/** A picture's story as plain text, at most `max` characters, cut at a word. */
export function storyExcerpt(body: string, max = 160): string {
  const kept: string[] = [];
  const text = body
    .replace(/\\([<>{}*_\[\]\\`])/g, (_m, c: string) => `\u0000${kept.push(c) - 1}\u0000`)
    .replace(/<[^>]*>/g, '')
    .replace(/^\s*[*_#>-]+\s*/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\u0000(\d+)\u0000/g, (_m, i: string) => kept[Number(i)])
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1).replace(/\s+\S*$/, '').replace(/[\s,;:.\-–]+$/, '');
  return `${cut}…`;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** An update's Markdown as HTML, checked as the editor checks it. Unreadable text falls back to plain paragraphs. */
export function updateHtml(text: string): string {
  const { problems, tree } = checkBody(text);
  if (tree && !problems.length) return renderPreview(tree);
  return text.split(/\n{2,}/).filter((s) => s.trim()).map((s) => `<p>${escapeHtml(s.trim())}</p>`).join('\n');
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Hanoi, Vietnam": the place's name and the country its coordinates fall in (never the country twice). */
export function placeLine(p: Picture): string {
  const loc = p.data.location;
  if (!loc) return '';
  const cc = loc.lat != null && loc.lng != null ? countryOf(loc.lng, loc.lat) : null;
  const country = cc ? COUNTRY_NAMES[cc] : undefined;
  const said = country && `, ${loc.name}`.toLowerCase().endsWith(`, ${country}`.toLowerCase());
  return country && !said ? `${loc.name}, ${country}` : loc.name;
}

/**
 * A picture as one record of the map's "photos" layer, the shape map-data.json
 * builds for Instagram posts. Null when the picture has no position.
 */
export function mapPhoto(p: Picture, _tripTitle: (id: string) => string | undefined) {
  const loc = p.data.location;
  if (loc?.lat == null || loc.lng == null) return null;
  const d = p.data.date;
  const names = { andy: 'Andy', beth: 'Beth' } as const;
  return {
    lat: loc.lat,
    lng: loc.lng,
    author: p.data.authors.map((a) => names[a]).join(' & '),
    caption: storyExcerpt(p.body ?? ''),
    when: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
    place: placeLine(p),
    link: { href: pictureHref(p), title: p.data.title },
    ...(p.data.onGlobe ? { pin: true } : {}),
    // A video's item is its still: the map shows that and the light clip, and only
    // fetches `src`, the full video, when somebody asks to watch it.
    media: p.data.photos.map((x) => (x.video
      ? { src: x.video.src, thumb: cover(x.src), poster: x.src, clip: x.video.clip, video: true, ...(x.video.sound ? {} : { silent: true }) }
      : { src: x.src, thumb: cover(x.src) })),
  };
}
