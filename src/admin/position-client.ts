/**
 * Browser side of the home guard, shared by the entry and picture editors.
 *
 * Home never goes on the map. Before an editor uses a position — and before
 * any outside service (the place-name lookup) hears of it — it asks this
 * site's own server here. The save checks again (home-guard.ts), so this is
 * for the author's sake: a refusal while they can still do something about it.
 */

/** Gives up after `ms`. `AbortSignal.timeout` is missing on older phones (Safari before 16), where every check would fail. */
export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === 'function') return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

/** Where a position came from. Only "typed" and "found" were chosen by a person; the rest get the stricter rules. */
export type Source = 'photo' | 'device' | 'typed' | 'found';

/**
 * Null when the position may be used; otherwise what to tell the author. Any
 * failure to get an answer counts as a refusal.
 */
export async function refusal(lat: number, lng: number, source: Source, countries?: string[]): Promise<string | null> {
  try {
    const res = await fetch('/api/admin/position', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-cleatus-admin': '1' },
      body: JSON.stringify({ lat, lng, source, countries }),
      signal: timeoutSignal(15_000),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) return typeof out.error === 'string' ? `The position couldn’t be checked: ${out.error}.` : `The position couldn’t be checked (HTTP ${res.status}).`;
    return out.ok === true ? null : String(out.message ?? 'That position can’t be used.');
  } catch {
    return 'The position couldn’t be checked just now — try again in a moment.';
  }
}

// Text that is, or hides, a position rather than a place name. It must never be sent to the place search as it stands.
export { looksLikePosition } from '../lib/latlng.ts';

/** What to say about text that was meant as a position and couldn't be read as one. */
export const unreadPosition = (text: string) =>
  /^\s*(https?:|geo:)|:\/\/|^\s*(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\//i.test(text)
    ? 'That link doesn’t say exactly where. Press and hold the spot in the maps app, and paste the two numbers it shows instead.'
    : 'Couldn’t read that as a position. It takes two numbers, latitude first, like 21.0285, 105.8542.';
