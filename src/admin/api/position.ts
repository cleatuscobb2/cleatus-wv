/**
 * POST /api/admin/position — may this position go on the public map?
 *
 * The editors ask before they use a position, and before any outside service
 * (the place-name lookup) hears of it: the phone's own fix, a photograph's
 * GPS, numbers typed in, a search result picked. The answer is yes or a
 * reason; nothing is stored, logged or sent on, and no coordinate comes back.
 * The same rules run again when the entry or picture is saved
 * (../home-guard.ts), so this is for the author's sake — a refusal while they
 * can still do something about it.
 *
 *   { lat, lng, source?: "photo" | "device" | "typed" | "found", countries?: string[] }
 *   → { ok: true } | { ok: false, why, message }
 *
 * A position that doesn't say where it came from is treated as one nobody
 * chose, which is the stricter case.
 */
import type { APIRoute } from 'astro';
import { guard, json } from '../guard.ts';
import { WHY } from '../home-zones.ts';
import { checkPosition } from '../home-guard.ts';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;
  let input: { lat?: unknown; lng?: unknown; source?: unknown; countries?: unknown } | null = null;
  try { input = await request.json(); } catch { /* handled below */ }
  const lat = typeof input?.lat === 'number' ? input.lat : NaN;
  const lng = typeof input?.lng === 'number' ? input.lng : NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return json({ error: 'expected a latitude and a longitude' }, 400);
  }
  const countries = Array.isArray(input?.countries)
    ? input.countries.filter((c): c is string => typeof c === 'string' && /^[A-Z]{2}$/.test(c)).slice(0, 40)
    : undefined;
  const verdict = checkPosition(lat, lng, { source: input?.source, countries });
  return json(verdict.ok ? { ok: true } : { ok: false, why: verdict.why, message: WHY[verdict.why] });
};
