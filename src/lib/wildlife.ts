/** The fauna and flora gallery: src/data/wildlife.ts with each photo looked up. Pure. */
import { KINDS, WILDLIFE, type Kind, type Sighting } from '../data/wildlife.ts';
import type { SitePhoto } from './site-photo.ts';

export interface Seen extends Sighting {
  pic: SitePhoto;
  /** What he said about it, if it was more than its name; else his few words for it, in quotes. */
  words: string;
}
export interface Group { kind: Kind; label: string; items: Seen[] }

/** Hashtags standing in for a place in the middle of a sentence. */
const TAG_WORDS: Record<string, string> = { ngorongorocrater: 'Ngorongoro Crater', queenelizabethpark: 'Queen Elizabeth Park' };
const tagWord = (tag: string) => TAG_WORDS[tag.toLowerCase()] ?? tag.charAt(0).toUpperCase() + tag.slice(1);

/**
 * His caption as a sentence or two about the animal. The hashtags at the end go, unless the
 * sentence needs the first of them ("a termite mound in #tarangire"); so does an opening that
 * is only the name and its Latin. A caption that is no more than a label comes back empty.
 */
export function captionWords(caption: string, latin = ''): string {
  const text = caption
    .replace(/@liztiz_wv\b/g, 'Beth')
    // One caption has a stray letter after its last hashtag.
    .replace(/(?:\s*#\S+)+(?:\s+\p{L})?\s*$/u, (run, at: number, whole: string) =>
      (/\b(?:in|of|the|at|on|from|near|to)$/i.test(whole.slice(0, at).trimEnd())
        ? ` ${tagWord(run.match(/#([\p{L}\p{N}_]+)/u)?.[1] ?? '')}.`
        : ''))
    .replace(/#([\p{L}\p{N}_]+)/gu, (_, tag: string) => tagWord(tag))
    .replace(/\s+/g, ' ')
    .trim();
  const opening = text.match(/^[^.()]+\([^()]+\)[^.()]{0,12}\.\s*/)?.[0] ?? '';
  const isName = /\(aka /i.test(opening) || (latin !== '' && opening.toLowerCase().includes(latin.toLowerCase()));
  const words = isName ? text.slice(opening.length) : text;
  return words.length >= 40 ? words : '';
}

/** Each group that has a picture, in the order of KINDS. */
export function gallery(find: (src: string) => SitePhoto | null, list: Sighting[] = WILDLIFE): Group[] {
  return (Object.keys(KINDS) as Kind[])
    .map((kind) => ({
      kind,
      label: KINDS[kind],
      items: list.flatMap((s) => {
        if (s.kind !== kind) return [];
        const pic = find(s.photo);
        return pic ? [{ ...s, pic, words: captionWords(pic.caption, s.latin) || (s.said ? `“${s.said}”` : '') }] : [];
      }),
    }))
    .filter((g) => g.items.length > 0);
}

export const countAll = (groups: Group[]) => ({
  photos: groups.reduce((n, g) => n + g.items.length, 0),
  countries: new Set(groups.flatMap((g) => g.items.map((i) => i.country))).size,
});
