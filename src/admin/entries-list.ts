/**
 * The shape of /admin/entries: every entry, grouped by trip, newest first all
 * the way down — the entry someone wants to change is usually the one they
 * wrote last. Pure, so the ordering and the search can be tested.
 */

export interface EntryRow {
  trip: string;
  slug: string;
  title: string;
  /** ISO day, `2026-12-23`. */
  date: string;
  day: number | null;
  authors: string[];
  draft: boolean;
  /** How the entry opens, for the search box. */
  excerpt: string;
  /** Where it was written about, when it says. */
  place?: string | null;
  /** True when that place has a latitude and longitude: it is on the map. */
  pinned?: boolean;
}

export interface TripHead {
  id: string;
  title: string;
  short: string;
  /** ISO day; empty when the trip has no file of its own. */
  start: string;
  end: string;
  /** False for entries filed under a trip that has no trip file. */
  known: boolean;
}

export interface TripGroup {
  trip: TripHead;
  entries: EntryRow[];
}

/** Newest first: by date, then trek day, then web address so the order never flickers. */
export function newestFirst(a: EntryRow, b: EntryRow): number {
  return b.date.localeCompare(a.date) || (b.day ?? 0) - (a.day ?? 0) || b.slug.localeCompare(a.slug);
}

/**
 * Trips newest first, each with its entries newest first. A trip with no
 * entries is left out; entries whose trip has no file still get a group (named
 * by its folder, last), so no entry can go missing from the list.
 */
export function groupEntries(rows: EntryRow[], trips: Omit<TripHead, 'known'>[]): TripGroup[] {
  const byTrip = new Map<string, EntryRow[]>();
  for (const r of rows) byTrip.set(r.trip, [...(byTrip.get(r.trip) ?? []), r]);

  const groups: TripGroup[] = [];
  for (const t of [...trips].sort((a, b) => b.start.localeCompare(a.start) || a.id.localeCompare(b.id))) {
    const entries = byTrip.get(t.id);
    if (!entries) continue;
    groups.push({ trip: { ...t, known: true }, entries: entries.sort(newestFirst) });
    byTrip.delete(t.id);
  }
  for (const id of [...byTrip.keys()].sort()) {
    groups.push({
      trip: { id, title: id, short: id, start: '', end: '', known: false },
      entries: byTrip.get(id)!.sort(newestFirst),
    });
  }
  return groups;
}

/** Lower case, with a phone's curly quotes made straight, so `haven’t` finds `haven't` and the reverse. */
const plain = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').toLowerCase();

/** What the search box looks through, made plain once on the server. */
export const haystack = (r: Pick<EntryRow, 'title' | 'excerpt'>) => plain(`${r.title} ${r.excerpt}`);

/** Every word typed must appear somewhere; order, case and the style of quote marks don't matter. */
export function matches(hay: string, query: string): boolean {
  const words = plain(query).split(/\s+/).filter(Boolean);
  return words.every((w) => hay.includes(w));
}

const NAMES: Record<string, string> = { andy: 'Andy', beth: 'Beth' };

export const byline = (authors: string[]) => authors.map((a) => NAMES[a] ?? a).join(' & ');

/** `2026-12-23` → `23 Dec 2026`, in UTC so no time zone can move the day. */
export function fmtDay(iso: string): string {
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (Number.isNaN(t)) return iso;
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}
