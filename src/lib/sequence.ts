/**
 * The photographs a trip's card plays through in the home page's "Every trip" row, first to last.
 *
 * They are the trip's own: its cover, then the first photograph of each entry, spread over the whole
 * trip. A trip with only a few of those gives all the photographs in its entries, and after that the
 * ones posted to Instagram from it, so that a trip nobody wrote up in pictures still has something to
 * show. scripts/covers.ts asks the same question, so the small copies are there when the page is built.
 */
import { firstStill, mediaIn } from './entry-media.ts';

/** The most one card plays, and how few is too few to go by first photographs alone. */
export const MOST = 8;
const FEW = 6;
/** Narrower than this looks soft on a card, so it is only used when there is nothing better. */
const SHARP = 400;

const unique = (list: (string | null)[]) => [...new Set(list.filter((s): s is string => Boolean(s)))];

/** The photographs in a trip's entries to choose from. The entries' texts are in the order they happened. */
export function inEntries(texts: (string | undefined)[]): string[] {
  const firsts = unique(texts.map(firstStill));
  return firsts.length >= FEW ? firsts : unique(texts.flatMap((t) => mediaIn(t ?? '').map((m) => m.src)));
}

export interface TripPhotos {
  /** The trip's cover: always the one the card opens on. */
  hero: string | null;
  texts: (string | undefined)[];
  /** The ones posted from the trip, oldest first. */
  instagram: string[];
  /** How wide a photograph is, or null when nobody has measured it. */
  width: (src: string) => number | null;
}

export function sequence({ hero, texts, instagram, width }: TripPhotos): string[] {
  const own = unique([hero, ...inEntries(texts)]);
  const all = own.length >= FEW ? own : unique([...own, ...instagram]);
  if (!all.length) return [];
  const sharp = all.filter((s, i) => (hero && i === 0) || (width(s) ?? SHARP) >= SHARP);
  const list = sharp.length > 2 ? sharp : all;
  if (list.length <= MOST) return list;
  return Array.from({ length: MOST }, (_, i) => list[Math.round((i * (list.length - 1)) / (MOST - 1))]);
}
