/**
 * The name the entry editor fills in for a position: the town before the street
 * corner, because this is the name the front page shows for where we are.
 *
 * The same request as `nameAt` in ../../place-search.ts (OpenStreetMap's
 * Nominatim), with the entry editor's own order of preference. Only ever called
 * with a position this site's server has allowed.
 */
import { timeoutSignal } from '../../position-client.ts';

const NOMINATIM = 'https://nominatim.openstreetmap.org';

export interface ReverseAnswer { name?: string; display_name?: string; address?: Record<string, string> }

/** The town, then smaller and larger things, from a reverse lookup's answer. */
export function townOf(r: ReverseAnswer): string | null {
  const a = r.address ?? {};
  return a.city || a.town || a.village || a.hamlet || r.name || a.suburb || a.county || a.state || r.display_name?.split(',')[0] || null;
}

/** A town's name for a position, or null when there isn't one or the lookup didn't answer. Never throws. */
export async function townAt(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await fetch(`${NOMINATIM}/reverse?format=jsonv2&zoom=14&accept-language=en&lat=${lat}&lon=${lng}`, { signal: timeoutSignal(8_000) });
    return townOf((await res.json()) as ReverseAnswer);
  } catch {
    return null; // the position alone is still saved
  }
}
