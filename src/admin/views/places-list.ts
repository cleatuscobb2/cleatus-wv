/**
 * The working list behind /admin/places: reading a pasted line, finding it,
 * and what a save would add, remove and change. No React and no page here, so
 * it can be tested on its own; Places.tsx draws it.
 */
import { looksLikePosition } from '../position-client.ts';

/** A place added by hand, as src/content/places/visited.json holds it. No `id` until the server gives it one. */
export interface Hand {
  id?: string; name: string; country: string; lat: number; lng: number;
  when?: string; note?: string; dived?: boolean;
}
/** A place the entries already put on the map; `n` is how many of them. */
export interface FromEntry { name: string; lat: number; lng: number; n: number }
/** One answer from OpenStreetMap's place search. */
export interface Hit {
  name?: string; display_name: string; lat: string; lon: string;
  addresstype?: string; address?: { country_code?: string };
}
/** One pasted line and what was found for it. */
export interface Found {
  line: string; when?: string; note?: string; dived?: boolean;
  hits: Hit[]; pick: number; keep: boolean; name: string;
}
export type Names = Record<string, string>;

const km = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180;
  const h = Math.sin(((b[1] - a[1]) * r) / 2) ** 2
    + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/** Something already on the map within 25 km of here, in words; '' if nothing is. */
export function nearby(lat: number, lng: number, fromEntries: readonly FromEntry[], hand: readonly Hand[]): string {
  const e = fromEntries.find((p) => km([p.lng, p.lat], [lng, lat]) < 25);
  if (e) return `${e.name} is already on the map (${e.n} ${e.n === 1 ? 'entry' : 'entries'})`;
  const h = hand.find((p) => km([p.lng, p.lat], [lng, lat]) < 25);
  if (h) return `${h.name} is already in your list`;
  return '';
}

const WHEN = /\s+(\d{4}(?:-(?:0[1-9]|1[0-2]))?)$/;
const DIVE = /\s*(?:\(dived?\)|🤿)\s*/i;

/** "Cozumel, Mexico 2007 — the wall (dive)" as a name to search for, a year, a note and a dive mark. */
export function parseLine(whole: string) {
  const dived = DIVE.test(whole) || undefined;
  const line = whole.replace(DIVE, ' ').trim();
  let [q, ...rest] = line.split(/\s+(?:—|–|--|-)\s+/);
  const note = rest.join(' — ').trim() || undefined;
  const m = q.match(WHEN);
  const when = m?.[1];
  if (m) q = q.slice(0, m.index);
  return { q: q.trim(), when, note, dived };
}

export const shortName = (h: Hit) => h.name || h.display_name.split(',')[0];
export const ccOf = (h: Hit) => (h.address?.country_code ?? '').toUpperCase();

const NOMINATIM = 'https://nominatim.openstreetmap.org';

/** Up to five matches in a country the site knows. A search that fails counts as finding nothing. */
export async function search(q: string, names: Names, get: (url: string) => Promise<Response> = (url) => fetch(url)): Promise<Hit[]> {
  // Names only: a line that is, or hides, a position is never sent to the search.
  if (looksLikePosition(q)) return [];
  try {
    const res = await get(`${NOMINATIM}/search?format=jsonv2&addressdetails=1&limit=5&accept-language=en&q=${encodeURIComponent(q)}`);
    return ((await res.json()) as Hit[]).filter((h) => ccOf(h) && names[ccOf(h)]);
  } catch {
    return []; // shown as not found
  }
}

/**
 * The search for one pasted line. The whole line is looked at before it is split: "21.0285 - 105.8542"
 * splits at its dash into a name and a note that each look harmless, and half a position would be sent.
 */
export function searchLine(whole: string, names: Names, get?: (url: string) => Promise<Response>): Promise<Hit[]> {
  if (looksLikePosition(whole)) return Promise.resolve([]);
  const { q } = parseLine(whole);
  // A name has a letter in it. A line of digits alone is half of something else.
  if (!/\p{L}/u.test(q)) return Promise.resolve([]);
  return search(q, names, get);
}

/**
 * Which pasted lines may go to the place search at all. A position can arrive over two lines
 * ("21.0285", then "105.8542"), and each half alone looks harmless: so every line is also read
 * together with the one before it and the one after it, and both halves are held back.
 */
export function searchable(lines: readonly string[]): boolean[] {
  const pair = (i: number) => i >= 0 && i + 1 < lines.length && looksLikePosition(`${lines[i]}\n${lines[i + 1]}`);
  return lines.map((line, i) => !looksLikePosition(line) && !pair(i - 1) && !pair(i));
}

/** A line with its matches: the first one picked, and ticked if there is one. */
export function foundFor(line: string, hits: Hit[]): Found {
  const { q, when, note, dived } = parseLine(line);
  return { line, when, note, dived, hits, pick: 0, keep: hits.length > 0, name: hits[0] ? shortName(hits[0]) : q };
}

/* ---- the list being worked on ------------------------------------------------------ */

/** `key` is for drawing only and is never sent. */
export interface Keyed<T> { key: number; it: T }
export interface Work { rows: Keyed<Found>[]; hand: Keyed<Hand>[]; nextKey: number }

export const startWork = (hand: readonly Hand[]): Work => ({
  rows: [], hand: hand.map((it, key) => ({ key, it })), nextKey: hand.length,
});

export type Act =
  | { do: 'found'; fresh: Found[]; fromEntries: readonly FromEntry[] }
  | { do: 'row'; key: number; set: Partial<Pick<Found, 'name' | 'when' | 'dived' | 'keep'>> }
  | { do: 'pick'; key: number; pick: number }
  | { do: 'dropRow'; key: number }
  | { do: 'hand'; key: number; set: Partial<Pick<Hand, 'when' | 'note' | 'dived'>> }
  | { do: 'dropHand'; key: number };

const change = <T>(list: Keyed<T>[], key: number, f: (it: T) => T) =>
  list.map((k) => (k.key === key ? { key, it: f(k.it) } : k));

export function work(w: Work, a: Act): Work {
  switch (a.do) {
    case 'found': {
      const hand = w.hand.map((k) => k.it);
      const fresh = a.fresh.map((r, i) => {
        const h = r.hits[r.pick];
        // Already on the map: shown, but left for them to tick.
        const near = h && nearby(Number(h.lat), Number(h.lon), a.fromEntries, hand);
        return { key: w.nextKey + i, it: near ? { ...r, keep: false } : r };
      });
      return { ...w, rows: [...w.rows, ...fresh], nextKey: w.nextKey + fresh.length };
    }
    case 'row': return { ...w, rows: change(w.rows, a.key, (r) => ({ ...r, ...a.set })) };
    case 'pick': return { ...w, rows: change(w.rows, a.key, (r) => ({ ...r, pick: a.pick, name: shortName(r.hits[a.pick]) })) };
    case 'dropRow': return { ...w, rows: w.rows.filter((k) => k.key !== a.key) };
    case 'hand': return { ...w, hand: change(w.hand, a.key, (p) => ({ ...p, ...a.set })) };
    case 'dropHand': return { ...w, hand: w.hand.filter((k) => k.key !== a.key) };
  }
}

const WHEN_OK = /^\d{4}(-(0[1-9]|1[0-2]))?$/;

const toAdd = (w: Work): Hand[] => w.rows.map((k) => k.it).filter((r) => r.keep && r.hits.length).map((r) => {
  const h = r.hits[r.pick];
  return {
    name: r.name.trim() || shortName(h), country: ccOf(h), lat: Number(h.lat), lng: Number(h.lon),
    ...(r.when ? { when: r.when } : {}), ...(r.note ? { note: r.note } : {}), ...(r.dived ? { dived: true } : {}),
  };
});

/** The whole list as a save would send it. */
export const next = (w: Work): Hand[] => [...w.hand.map((k) => k.it), ...toAdd(w)];

/** What a save would do, in words, and whether there is one to make. */
export function pending(w: Work, saved: readonly Hand[]): { text: string; bad: boolean; canSave: boolean; dirty: boolean } {
  const hand = w.hand.map((k) => k.it);
  const adding = toAdd(w).length;
  const ids = new Set(hand.map((p) => p.id));
  const removing = saved.filter((p) => !ids.has(p.id)).length;
  const editing = hand.filter((p) => {
    const o = saved.find((s) => s.id === p.id);
    return o && ((o.when ?? '') !== (p.when ?? '') || (o.note ?? '') !== (p.note ?? '') || !!o.dived !== !!p.dived);
  }).length;
  const parts = [
    adding ? `add ${adding}` : '', removing ? `remove ${removing}` : '', editing ? `change ${editing}` : '',
  ].filter(Boolean);
  const bad = next(w).filter((p) => p.when && !WHEN_OK.test(p.when)).map((p) => p.name);
  return {
    text: bad.length ? `Fix the year on ${bad.join(', ')} — YYYY or YYYY-MM.`
      : parts.length ? `Will ${parts.join(', ')}.` : 'No changes.',
    bad: bad.length > 0,
    canSave: parts.length > 0 && !bad.length,
    // Something would be lost by leaving, whether or not it can be saved as it stands.
    dirty: parts.length > 0,
  };
}

/** By country, then name. The language is fixed so the server and the browser put them in the same order. */
export const inOrder = (hand: readonly Keyed<Hand>[], names: Names) => [...hand].sort(({ it: a }, { it: b }) =>
  (names[a.country] ?? a.country).localeCompare(names[b.country] ?? b.country, 'en') || a.name.localeCompare(b.name, 'en'));
