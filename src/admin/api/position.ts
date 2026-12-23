/**
 * POST /api/admin/position — may this position go on the public map?
 *
 * The editor asks before it uses a position: the phone's own fix, a
 * photograph's GPS, numbers typed in. The answer is yes or a reason; nothing is
 * stored, logged or sent on, and no coordinate comes back. The same rules run
 * again when the entry is saved (../home-zones.ts), so this is for the
 * author's sake — a refusal while they can still do something about it.
 *
 *   { lat, lng, auto?: boolean, countries?: string[] }
 *   → { ok: true } | { ok: false, why, message }
 */
import type { APIRoute } from 'astro';
import { guard, json } from '../guard.ts';
import { homeZones, vetPosition, WHY } from '../home-zones.ts';
import { countryOf } from '../../lib/country-at.ts';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;
  let input: { lat?: unknown; lng?: unknown; auto?: unknown; countries?: unknown } | null = null;
  try { input = await request.json(); } catch { /* handled below */ }
  const lat = typeof input?.lat === 'number' ? input.lat : NaN;
  const lng = typeof input?.lng === 'number' ? input.lng : NaN;
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return json({ error: 'expected a latitude and a longitude' }, 400);
  }
  const countries = Array.isArray(input?.countries)
    ? input.countries.filter((c): c is string => typeof c === 'string' && /^[A-Z]{2}$/.test(c)).slice(0, 40)
    : undefined;
  const verdict = vetPosition(lat, lng, { zones: homeZones(), auto: input?.auto === true, countries, countryOf });
  return json(verdict.ok ? { ok: true } : { ok: false, why: verdict.why, message: WHY[verdict.why] });
};
