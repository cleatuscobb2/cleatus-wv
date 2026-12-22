import type { Days, Sel } from './selection.ts';
import type { AnalyticsData, PageDetail, Series, VercelResult } from './types.ts';

export interface Source {
  overview(days: Days): Promise<AnalyticsData>;
  page(path: string, days: Days): Promise<PageDetail>;
  series(sel: Sel, days: Days): Promise<Series>;
  vercel(days: Days): Promise<VercelResult>;
}

const API = '/api/admin/analytics';
export const NO_SERIES = 'There are no daily numbers for this selection.';
type Early = { days: number; res: Promise<Response> };

async function read<T>(res: Response): Promise<T> {
  const text = await res.text();
  let body: unknown;
  try { body = JSON.parse(text); } catch { body = undefined; }
  if (!res.ok) {
    const msg = body && typeof body === 'object' && typeof (body as { error?: unknown }).error === 'string'
      ? (body as { error: string }).error : '';
    throw new Error(msg || `Couldn't read the numbers (${res.status}). If you've been signed out, sign in again.`);
  }
  if (body === undefined) throw new Error("Couldn't read the numbers. If you've been signed out, sign in again.");
  return body as T;
}

export function apiSource(fetcher: typeof fetch = (...a) => fetch(...a)): Source {
  const get = async <T>(qs: string): Promise<T> => read<T>(await fetcher(`${API}?${qs}`));
  return {
    async overview(days) {
      // The inline script on the page starts the first fetch early; use it once, for the same period.
      const g = globalThis as unknown as { __anFirst?: Early };
      const early = g.__anFirst;
      if (early) {
        delete g.__anFirst;
        if (early.days === days) return read<AnalyticsData>(await early.res);
      }
      return get<AnalyticsData>(`days=${days}`);
    },
    page: (path, days) => get<PageDetail>(`days=${days}&path=${encodeURIComponent(path)}`),
    async series(sel, days) {
      const res = await fetcher(`${API}?days=${days}&series=${sel.kind}&key=${encodeURIComponent(sel.key)}`); // encodeURIComponent leaves ( ) as they are: key=(direct)
      // A 400 is the server saying this isn't a selection it keeps daily numbers for: not a crash.
      if (res.status === 400) throw new Error(NO_SERIES);
      const s = await read<Series>(res);
      if (!s || s.kind !== sel.kind || typeof s.key !== 'string') throw new Error(NO_SERIES);
      // The server answers with its cleaned key (a page path, lowercased, with its slash); this
      // answer is for the asked selection, so it carries the asked key and the panels match it.
      return { ...s, key: sel.key };
    },
    vercel: (days) => get<VercelResult>(`days=${days}&vercel=1`),
  };
}

/** What to say when a load fails. fetch's own failure ("Load failed", "Failed to fetch") is a TypeError. */
export function loadMessage(e: unknown): string {
  if (e instanceof TypeError) return "The numbers didn't load. Check the connection and try again.";
  return (e instanceof Error && e.message) || "Couldn't read the numbers.";
}

// Keeps only the latest request: an older answer arriving late is dropped.
export function makeGate(): { next(): number; current(id: number): boolean } {
  let latest = 0;
  return { next: () => ++latest, current: (id) => id === latest };
}

export async function pickSource(): Promise<Source> {
  if (import.meta.env.DEV) {
    const q = new URLSearchParams(location.search);
    if (q.has('fixture')) {
      const v = q.get('fixture');
      const { fixtureSource } = await import('./dev/fixture.ts');
      return fixtureSource(v === 'empty' ? 'empty' : v === 'error' ? 'error' : 'full');
    }
  }
  return apiSource();
}
