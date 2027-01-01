/** Choosing and ordering the cards on /fauna-and-flora/. Pure, and light enough to go to the browser. */

export interface Card {
  kind: string;
  where: string;
  /** ISO, of the photograph. */
  date: string;
  name: string;
  /** Everything the card says, folded (see `fold`). */
  text: string;
}
export interface Choice { kind: string; where: string; find: string }

export const SORTS = ['kind', 'newest', 'oldest', 'name', 'shuffled'] as const;
export type Sort = (typeof SORTS)[number];
export const isSort = (s: string): s is Sort => (SORTS as readonly string[]).includes(s);

/** Lower case, no accents, one sort of apostrophe: "tui" finds the Tūī. */
export const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[’‘]/g, "'").toLowerCase().replace(/\s+/g, ' ').trim();

/** Every word of the search has to be on the card, in any order. */
const found = (card: Card, find: string) => fold(find).split(' ').every((w) => card.text.includes(w));

export const matches = (card: Card, c: Choice): boolean =>
  (!c.kind || card.kind === c.kind) && (!c.where || card.where === c.where) && found(card, c.find);

/**
 * How many each chip would show, given everything else that is chosen. '' is the chip for all
 * of them. A chip with none can be switched off, so no one chooses their way to an empty page.
 */
export function counts(cards: Card[], c: Choice, by: 'kind' | 'where'): Map<string, number> {
  const out = new Map<string, number>([['', 0]]);
  for (const card of cards) {
    if (!matches(card, { ...c, [by]: '' })) continue;
    out.set('', out.get('')! + 1);
    out.set(card[by], (out.get(card[by]) ?? 0) + 1);
  }
  return out;
}

/** Positions in `cards`, in the order to show them. Ties keep the page's own order. */
export function order(cards: Card[], sort: Sort, random: () => number = Math.random): number[] {
  const at = cards.map((_, i) => i);
  if (sort === 'newest') return at.sort((a, b) => cards[b].date.localeCompare(cards[a].date) || a - b);
  if (sort === 'oldest') return at.sort((a, b) => cards[a].date.localeCompare(cards[b].date) || a - b);
  if (sort === 'name') return at.sort((a, b) => cards[a].name.localeCompare(cards[b].name, 'en') || a - b);
  if (sort === 'shuffled') {
    for (let i = at.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [at[i], at[j]] = [at[j], at[i]];
    }
  }
  return at;
}
