/**
 * Reading pictures for the public pages (/pictures/, the map, tags, the home
 * reel, trip pages). Loads under plain node for the tests: types only from
 * astro:content, and never src/lib/entries.ts, which imports it as a value.
 */
import type { CollectionEntry } from 'astro:content';
import { checkBody, renderPreview } from '../admin/mdx.ts';
import { cover } from './covers.ts';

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
  const text = body
    .replace(/<[^>]*>/g, '')
    .replace(/^\s*[*_#>-]+\s*/gm, '')
    .replace(/\\([{}<])/g, '$1')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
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
