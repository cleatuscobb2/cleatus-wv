/**
 * Browser side of the home guard, shared by the entry and picture editors.
 *
 * Home never goes on the map. Before an editor uses a position — and before
 * any outside service (the place-name lookup) hears of it — it asks this
 * site's own server here. The save checks again (home-guard.ts), so this is
 * for the author's sake: a refusal while they can still do something about it.
 */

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
      signal: AbortSignal.timeout(15_000),
    });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) return typeof out.error === 'string' ? `The position couldn’t be checked: ${out.error}.` : `The position couldn’t be checked (HTTP ${res.status}).`;
    return out.ok === true ? null : String(out.message ?? 'That position can’t be used.');
  } catch {
    return 'The position couldn’t be checked just now — try again in a moment.';
  }
}

/**
 * Text that is, or hides, a position rather than a place name: two decimal
 * numbers, or a link. It must never be sent to the place search as it stands.
 */
export const looksLikePosition = (text: string) =>
  /^\s*(https?:|geo:)/i.test(text) || /[-+]?\d{1,3}[.,]\d{2,}\D+?[-+]?\d{1,3}[.,]\d{2,}/.test(text);
