/**
 * What /admin/entries shows for a given search, and how that search is kept in the
 * address. Pure, and safe in the browser: views/Entries.tsx draws the answer.
 */
import { matches } from '../entries-list.ts';

export interface EntryItem {
  slug: string;
  title: string;
  /** "23 Dec 2026", already written out. */
  date: string;
  day: number | null;
  by: string;
  place: string | null;
  /** The place has a latitude and longitude: it is on the map. */
  pinned: boolean;
  draft: boolean;
  /** What the search box looks through (`haystack` in ../entries-list.ts). */
  hay: string;
}

export interface EntryGroup {
  id: string;
  title: string;
  short: string;
  /** "2 Feb 2024 – 9 Feb 2024"; null when the trip has no file of its own. */
  dates: string | null;
  /** False for entries filed under a trip that has no trip file: there is nothing to edit. */
  known: boolean;
  entries: EntryItem[];
}

export interface Search {
  text: string;
  /** A trip's id; empty for all of them. */
  trip: string;
  drafts: boolean;
  nopin: boolean;
}

export const NO_SEARCH: Search = { text: '', trip: '', drafts: false, nopin: false };

export const count = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

export const isFiltered = (s: Search) => !!s.text.trim() || !!s.trip || s.drafts || s.nopin;

export interface Shown extends EntryGroup {
  /** "12 entries", or "3 of 12" when the search leaves some out. */
  tally: string;
}

/** The trips with something to show, each cut down to the entries that match. */
export function select(groups: EntryGroup[], s: Search): { groups: Shown[]; visible: number; total: number; tally: string } {
  const text = s.text.trim();
  const out: Shown[] = [];
  let visible = 0;
  let total = 0;
  for (const g of groups) {
    total += g.entries.length;
    if (s.trip && s.trip !== g.id) continue;
    const entries = g.entries.filter((e) => (!s.drafts || e.draft) && (!s.nopin || !e.pinned) && matches(e.hay, text));
    if (!entries.length) continue;
    visible += entries.length;
    out.push({ ...g, entries, tally: entries.length === g.entries.length ? count(entries.length) : `${entries.length} of ${g.entries.length}` });
  }
  return { groups: out, visible, total, tally: isFiltered(s) ? `${visible} of ${count(total)}` : count(total) };
}

/**
 * The search an address asks for. `typed` is what the controls already hold: on a slow
 * phone someone can type before the page's script has arrived, and that must not be lost.
 * A trip that isn't in the list, or a tick box the page doesn't show, is ignored.
 */
export function searchFrom(query: string, typed: Search, groups: EntryGroup[]): Search {
  const p = new URLSearchParams(query);
  const trip = p.get('trip') ?? '';
  const some = (test: (e: EntryItem) => boolean) => groups.some((g) => g.entries.some(test));
  return {
    text: p.get('q') ?? typed.text,
    trip: groups.some((g) => g.id === trip) ? trip : typed.trip,
    drafts: (p.get('drafts') === '1' || typed.drafts) && some((e) => e.draft),
    nopin: (p.get('nopin') === '1' || typed.nopin) && some((e) => !e.pinned),
  };
}

/** The address for a search. The `#trip-…` anchor stays only while everything is shown. */
export function addressOf(pathname: string, s: Search, hash: string): string {
  const p = new URLSearchParams();
  if (s.text.trim()) p.set('q', s.text.trim());
  if (s.trip) p.set('trip', s.trip);
  if (s.drafts) p.set('drafts', '1');
  if (s.nopin) p.set('nopin', '1');
  const q = p.toString();
  return `${pathname}${q ? `?${q}` : ''}${isFiltered(s) ? '' : hash}`;
}
