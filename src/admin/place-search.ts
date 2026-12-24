/**
 * Browser side of the place picker: OpenStreetMap's Nominatim, at the same
 * addresses and with the same parameters the entry editor uses.
 *
 * Their usage policy asks for occasional searches started by a person, so the
 * pages call these only on a click or Enter — never as someone types, and
 * never on their own after an upload.
 */
import { looksLikePosition } from '../lib/latlng.ts';
import { timeoutSignal } from './position-client.ts';

const NOMINATIM = 'https://nominatim.openstreetmap.org';

export interface PlaceHit {
  /** Short name for the place box, e.g. "Lisbon". */
  name: string;
  /** The full description, to tell hits apart. */
  label: string;
  lat: number;
  lng: number;
}

/** Up to six places matching `q`. Throws when the search doesn't answer. */
export async function searchPlaces(q: string): Promise<PlaceHit[]> {
  // Names only. The pages check this before they call; this is the same check at the door.
  if (looksLikePosition(q)) return [];
  const res = await fetch(`${NOMINATIM}/search?format=jsonv2&limit=6&accept-language=en&q=${encodeURIComponent(q)}`);
  if (!res.ok) throw new Error(`place search answered ${res.status}`);
  const hits = (await res.json()) as { name?: string; display_name: string; lat: string; lon: string }[];
  return hits
    .map((h) => ({ name: h.name || h.display_name.split(',')[0], label: h.display_name, lat: Number(h.lat), lng: Number(h.lon) }))
    .filter((h) => Number.isFinite(h.lat) && Number.isFinite(h.lng));
}

/** A short name for what's at a position (village, town, city…), or null if there isn't one or the search didn't answer. */
export async function nameAt(lat: number, lng: number): Promise<string | null> {
  try {
    const res = await fetch(`${NOMINATIM}/reverse?format=jsonv2&zoom=14&accept-language=en&lat=${lat}&lon=${lng}`, { signal: timeoutSignal(8_000) });
    if (!res.ok) return null;
    const r = (await res.json()) as { name?: string; display_name?: string; address?: Record<string, string> };
    const a = r.address ?? {};
    return r.name || a.village || a.town || a.city || a.suburb || a.county || a.state || r.display_name?.split(',')[0] || null;
  } catch {
    return null;
  }
}
