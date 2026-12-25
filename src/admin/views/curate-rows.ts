/**
 * What the Tags & bylines page works out, away from how it is drawn: what an entry is set
 * to, what changed, which entries the filters show, and the words for each. Pure, so it is tested.
 */
export type AuthorKey = 'beth' | 'andy' | 'both';

/** One entry as the page receives it. */
export interface CurateEntry {
  path: string;
  /** The file's version when the page read it; the server refuses a save if it has moved on. */
  version: string;
  trip: string;
  tripShort: string;
  slug: string;
  title: string;
  date: string;
  day: number | null;
  authors: string[];
  tags: string[];
  bethCried: boolean;
  draft: boolean;
  excerpt: string;
}

/** What this page can change about an entry. Never edited in place: a change makes a new one. */
export interface Setting { readonly tags: readonly string[]; readonly cried: boolean; readonly by: AuthorKey }

/** As last saved, and as it stands on screen. */
export interface RowState { readonly orig: Setting; readonly cur: Setting }

export interface Filters { trip: string; by: '' | AuthorKey; untagged: boolean; changed: boolean; q: string }
export const NO_FILTERS: Filters = { trip: '', by: '', untagged: false, changed: false, q: '' };

export const NAMES: Record<AuthorKey, string> = { beth: 'Beth', andy: 'Andy', both: 'Both' };

export const keyOf = (a: readonly string[]): AuthorKey =>
  a.includes('andy') && a.includes('beth') ? 'both' : a.includes('andy') ? 'andy' : 'beth';
export const authorsOf = (k: AuthorKey): string[] => (k === 'both' ? ['andy', 'beth'] : [k]);

export function startOf(e: CurateEntry): RowState {
  const s: Setting = { tags: [...new Set(e.tags)], cried: e.bethCried, by: keyOf(e.authors) };
  return { orig: s, cur: s };
}

export const same = (a: Setting, b: Setting) =>
  a === b || (a.cried === b.cried && a.by === b.by && a.tags.length === b.tags.length && a.tags.every((t) => b.tags.includes(t)));
export const isDirty = (r: RowState) => !same(r.orig, r.cur);

export function withTag(s: Setting, tag: string, on: boolean): Setting {
  const rest = s.tags.filter((t) => t !== tag);
  return { ...s, tags: on ? [...rest, tag] : rest };
}

export function matches(f: Filters, e: CurateEntry, r: RowState): boolean {
  const q = f.q.trim().toLowerCase();
  return (!f.trip || e.trip === f.trip)
    && (!f.by || r.cur.by === f.by)
    && (!f.untagged || r.cur.tags.length === 0)
    && (!f.changed || isDirty(r))
    && (!q || e.title.toLowerCase().includes(q) || e.excerpt.toLowerCase().includes(q));
}

/** Each thing that changed on one entry, in the vocabulary's order. */
export function describe(tags: readonly string[], r: RowState): string[] {
  const parts: string[] = [];
  for (const t of tags) {
    const a = r.orig.tags.includes(t), b = r.cur.tags.includes(t);
    if (!a && b) parts.push(`+${t}`);
    if (a && !b) parts.push(`−${t}`);
  }
  if (r.orig.cried !== r.cur.cried) parts.push(r.cur.cried ? 'Beth cried' : 'Beth cried removed');
  if (r.orig.by !== r.cur.by) parts.push(`by ${NAMES[r.orig.by]} → ${NAMES[r.cur.by]}`);
  return parts;
}

export interface Change { e: CurateEntry; r: RowState }

/** The commit message offered in the review: a headline, then a line an entry. */
export function defaultMessage(tags: readonly string[], dirty: readonly Change[]): string {
  const kinds = new Set<string>();
  for (const { r } of dirty) {
    if (tags.some((t) => r.orig.tags.includes(t) !== r.cur.tags.includes(t))) kinds.add('tags');
    if (r.orig.cried !== r.cur.cried) kinds.add('Beth cried');
    if (r.orig.by !== r.cur.by) kinds.add('bylines');
  }
  const head = `Curate ${dirty.length} ${dirty.length === 1 ? 'entry' : 'entries'}: ${[...kinds].join(', ')}`;
  return `${head}\n\n${dirty.map(({ e, r }) => `- ${e.trip}/${e.slug}: ${describe(tags, r).join('  ')}`).join('\n')}`;
}

/** Someone else saved first. `paths` is the server's list of the files that moved on. */
export function conflictText(paths: unknown, entries: readonly CurateEntry[]): string {
  const list = Array.isArray(paths) ? paths.map(String) : [];
  const titles = list.map((p) => `“${entries.find((e) => e.path === p)?.title ?? p}”`).join(', ');
  return `Nothing was saved. Since this page loaded, someone else changed: ${titles || 'one of these entries'}. Note what you changed, reload the page to see their version, then make your changes again.`;
}

export interface SavedView { trip: string; by: '' | AuthorKey; untagged: boolean; q: string; scroll: number }

/** The filters and scroll kept across a reload; null when there are none, or they don't read. */
export function readView(raw: string | null, trips: readonly string[]): SavedView | null {
  let v: Partial<Record<keyof SavedView, unknown>> | null;
  try { v = JSON.parse(raw ?? 'null'); } catch { return null; }
  if (!v || typeof v !== 'object') return null;
  return {
    trip: typeof v.trip === 'string' && trips.includes(v.trip) ? v.trip : '',
    by: v.by === 'beth' || v.by === 'andy' || v.by === 'both' ? v.by : '',
    untagged: v.untagged === true,
    q: typeof v.q === 'string' ? v.q : '',
    scroll: typeof v.scroll === 'number' && v.scroll > 0 ? v.scroll : 0,
  };
}

/**
 * The "just saved" flag, `"<ms> [<commit>]"`: the commit is missing if the reload beat the
 * server's answer. Null when there is no flag, or it is over 15 seconds old.
 */
export function readSaving(raw: string | null, now: number): { commit: string | null } | null {
  const [at, commit] = (raw ?? '').split(' ');
  if (!at || !(now - Number(at) <= 15_000)) return null;
  return { commit: commit || null };
}
