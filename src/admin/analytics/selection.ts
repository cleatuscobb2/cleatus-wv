// 1 is the day in progress alone: the newest of the site's days (see TIME_ZONE in ../readers.ts).
export const PERIODS = [1, 7, 30, 90, 365] as const;
export type Days = 1 | 7 | 30 | 90 | 365;
export type SelKind = 'country' | 'source' | 'page';
export type Sel = { kind: SelKind; key: string };
export type Selection = Sel | null;
export interface View { days: Days; sel: Selection; zoom: [string, string] | null }
export const INITIAL: View = { days: 30, sel: null, zoom: null };
export type Action =
  | { type: 'days'; days: Days }
  | { type: 'select'; sel: Sel }
  | { type: 'clear' }
  | { type: 'zoom'; range: [string, string] | null }
  | { type: 'replace'; view: View };

export function reduce(v: View, a: Action): View {
  switch (a.type) {
    case 'days':
      return { days: a.days, sel: v.sel, zoom: null };
    case 'select':
      // One gate for every pick: a key the store and the server wouldn't accept (a path like
      // //host/, which a browser reads as another site) changes nothing.
      if (!validSelection(a.sel.kind, a.sel.key)) return v;
      if (v.sel && v.sel.kind === a.sel.kind && v.sel.key === a.sel.key) return { ...v, sel: null };
      return { ...v, sel: a.sel };
    case 'clear':
      return { ...v, sel: null };
    case 'zoom': {
      if (!a.range || a.range[0] === a.range[1]) return { ...v, zoom: null };
      const [x, y] = a.range;
      return { ...v, zoom: x <= y ? [x, y] : [y, x] };
    }
    case 'replace':
      return a.view;
  }
}

export function validSelection(kind: string, key: string): Selection {
  if (kind === 'country') return /^[A-Z]{2}$/.test(key) ? { kind, key } : null;
  // The server's seriesField accepts exactly these: (direct), or a lowercase host up to 80 characters.
  if (kind === 'source') return key === '(direct)' || /^[a-z0-9._-]{1,80}$/.test(key) ? { kind, key } : null;
  if (kind === 'page') {
    // The server's seriesField (Lane E) follows the same rules.
    if (!/^\/[a-z0-9\-/]{0,160}$/.test(key) || !key.endsWith('/')) return null;
    if (key.startsWith('/admin/') || key.startsWith('/api/')) return null;
    if (key.startsWith('//')) return null;
    return { kind, key };
  }
  return null;
}

export function decodeHash(hash: string): View {
  const p = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const d = Number(p.get('days'));
  const days = ((PERIODS as readonly number[]).includes(d) ? d : 30) as Days;
  // Precedence: page, then country, then source. Old links' other keys are ignored.
  let sel: Selection = null;
  for (const kind of ['page', 'country', 'source'] as const) {
    let key = p.get(kind);
    if (key === null) continue;
    // A typed page path is tidied as the server's cleanPath does: no query, lowercase, a closing slash.
    if (kind === 'page') { key = key.split(/[?#]/)[0].toLowerCase(); if (!key.endsWith('/')) key += '/'; }
    sel = validSelection(kind, key);
    if (sel) break;
  }
  return { days, sel, zoom: null };
}

export function encodeHash(v: View): string {
  const p = new URLSearchParams();
  p.set('days', String(v.days));
  if (v.sel) p.set(v.sel.kind, v.sel.key);
  return p.toString();
}
