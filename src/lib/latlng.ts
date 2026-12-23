/**
 * Reads a latitude and longitude out of whatever someone pastes: the two
 * numbers a phone's map shows when a spot is pressed ("21.0285, 105.8542"),
 * the same with compass letters, degrees-minutes-seconds, or a maps link that
 * names one exact spot. Latitude comes first unless the letters say otherwise.
 *
 * Returns null for anything it can't be sure of — never a guess. A wrong pin
 * is worse than no pin, so a link is read only where it marks a place: a
 * directions link, a search, a view that has merely been panned somewhere and
 * a link that may have been cut short are all refused.
 */
export interface LatLng { lat: number; lng: number }

const inRange = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/* ---- typed text ------------------------------------------------------------------ */

const NUM = String.raw`[-+]?\d{1,3}(?:[.,]\d+)?`;
const DEG = String.raw`(?:°|º|deg)`;
const MIN = String.raw`['′’]`;
const SEC = String.raw`(?:"|″|”|'')`;
/**
 * One coordinate: degrees, then minutes only if the degrees were marked, then
 * seconds only if there were minutes. Bare numbers therefore can't be read as
 * minutes or seconds: "35° 52.5" is not a pair.
 */
const BODY = String.raw`(${NUM})(?:\s*(${DEG})(?:\s*(\d{1,2}(?:\.\d+)?)\s*${MIN}(?:\s*(\d{1,2}(?:\.\d+)?)\s*${SEC})?)?)?`;
const L = '([NSEW])';
/** Compass letters in front of both, behind both, or not at all: never a mixture. */
const BEFORE = new RegExp(String.raw`^${L}\s*${BODY}\s*[,;\s]\s*${L}\s*${BODY}$`, 'i');
const AFTER = new RegExp(String.raw`^${BODY}\s*${L}\s*[,;\s]?\s*${BODY}\s*${L}$`, 'i');
const PLAIN = new RegExp(String.raw`^${BODY}\s*[,;\s]\s*${BODY}$`);

type Part = { value: number; axis: 'lat' | 'lng' | null; shape: string };

/** `g` is one BODY's four groups: the number, its degree sign, minutes, seconds. */
function one(mark: string | undefined, g: (string | undefined)[]): Part | null {
  const [deg = '', sign, min, sec] = g;
  const letter = (mark ?? '').toUpperCase();
  // A decimal comma ("21,0285") only when it can't be the separator: the pattern has already split the pair.
  const d = Number(deg.replace(',', '.'));
  const m = min == null ? 0 : Number(min);
  const s = sec == null ? 0 : Number(sec);
  if (!Number.isFinite(d) || m >= 60 || s >= 60) return null;
  if ((min != null || sec != null) && !Number.isInteger(d)) return null;
  if (sec != null && !Number.isInteger(m)) return null;
  const size = Math.abs(d) + m / 60 + s / 3600;
  const negative = d < 0 || Object.is(d, -0) || deg.trim().startsWith('-');
  if (letter && negative) return null; // "-21 S" says it twice, and nobody means that
  const value = letter === 'S' || letter === 'W' || negative ? -size : size;
  const axis = letter === 'N' || letter === 'S' ? 'lat' : letter === 'E' || letter === 'W' ? 'lng' : null;
  // Both halves of a pair are written the same way — a degree sign on one and not the other, or minutes
  // on one only, is more likely a single coordinate ("35° 52.5") than a pair.
  return { value, axis, shape: `${sign ? 'd' : ''}${min != null ? 'm' : ''}${sec != null ? 's' : ''}` };
}

function fromText(raw: string): LatLng | null {
  // "21,0285 105,8542" is a pair of decimal commas; "21.0285,105.8542" is a comma between two numbers.
  const tidy = raw.replace(/^\(|\)$/g, '').replace(/\s+/g, ' ');
  let a: Part | null = null;
  let b: Part | null = null;
  let m: RegExpMatchArray | null;
  if ((m = tidy.match(BEFORE))) { a = one(m[1], m.slice(2, 6)); b = one(m[6], m.slice(7, 11)); }
  else if ((m = tidy.match(AFTER))) { a = one(m[5], m.slice(1, 5)); b = one(m[10], m.slice(6, 10)); }
  else if ((m = tidy.match(PLAIN))) { a = one(undefined, m.slice(1, 5)); b = one(undefined, m.slice(5, 9)); }
  if (!a || !b) return null;
  if (a.shape !== b.shape) return null;
  if (a.axis && a.axis === b.axis) return null;
  // Letters decide the order; without them, latitude is first.
  const swap = a.axis === 'lng' || b.axis === 'lat';
  const lat = swap ? b.value : a.value;
  const lng = swap ? a.value : b.value;
  return inRange(lat, lng) ? { lat, lng } : null;
}

/* ---- maps links ------------------------------------------------------------------ */

/**
 * A number as a link writes it. The decimal point is required: every real
 * maps link has one, and a number without it is usually a link cut short
 * ("…!4d105"), a zoom level, or half of "10,000 Lakes".
 */
const D = String.raw`-?\d{1,3}\.\d+`;
/** Nothing of the number may follow: "21.03x" is not 21.03. */
const END = String.raw`(?![\d.])`;

const pair = (lat: string | undefined, lng: string | undefined): LatLng | null => {
  if (lat == null || lng == null) return null;
  const p = { lat: Number(lat), lng: Number(lng) };
  return inRange(p.lat, p.lng) ? p : null;
};

/** A query parameter whose whole value is "lat,lng". */
function paramPair(url: URL, names: string[]): LatLng | null {
  for (const name of names) {
    const v = url.searchParams.get(name);
    const m = v?.match(new RegExp(String.raw`^(?:loc:)?\s*(${D})\s*,\s*(${D})$`));
    if (m) return pair(m[1], m[2]);
  }
  return null;
}

function fromLink(raw: string): LatLng | null {
  const geo = raw.match(new RegExp(String.raw`^geo:(${D}),(${D})${END}`, 'i'));
  if (geo) return pair(geo[1], geo[2]);
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  const path = url.pathname;

  // Google Maps. A short link (maps.app.goo.gl) carries no position at all, and is refused with the rest.
  if (/^(maps\.)?google\.[a-z.]+$/.test(host) && (host.startsWith('maps.') || path.startsWith('/maps'))) {
    if (/\/dir(\/|$)/.test(path)) return null; // directions: two ends and a view, none of them "the place"
    // The pin itself, when the link has one.
    const pin = [...raw.matchAll(new RegExp(String.raw`!3d(${D})!4d(${D})${END}`, 'g'))];
    if (pin.length) return pin.length === 1 ? pair(pin[0][1], pin[0][2]) : null;
    const asked = paramPair(url, ['q', 'query']);
    if (asked) return asked;
    // Only the view's centre is left. That is the place when the link is nothing but a view;
    // on a place or search link it is just where the map happened to be.
    if (/\/(place|search)\//.test(path) || url.searchParams.has('q') || url.searchParams.has('query')) return null;
    const view = path.match(new RegExp(String.raw`^/maps/@(${D}),(${D})${END}`));
    return view ? pair(view[1], view[2]) : paramPair(url, ['ll']);
  }

  // OpenStreetMap: a marker, or failing that a plain view.
  if (/^(.+\.)?openstreetmap\.org$/.test(host) || host === 'osm.org') {
    if (path.startsWith('/directions') || url.searchParams.has('route')) return null;
    const m = new RegExp(String.raw`^${D}$`);
    const mlat = url.searchParams.get('mlat');
    const mlon = url.searchParams.get('mlon');
    if (mlat != null || mlon != null) return mlat && mlon && m.test(mlat) && m.test(mlon) ? pair(mlat, mlon) : null;
    if (path !== '/' && path !== '') return null; // a search, a node, a note: not a position this can vouch for
    const view = url.hash.match(new RegExp(String.raw`^#map=\d+(?:\.\d+)?/(${D})/(${D})${END}`));
    return view ? pair(view[1], view[2]) : null;
  }

  // Apple Maps: the dropped pin or the place's own coordinate.
  if (host === 'maps.apple.com') {
    const has = (name: string) => url.searchParams.has(name);
    if (has('daddr') || has('saddr')) return null;
    const exact = paramPair(url, ['coordinate', 'q']);
    if (exact) return exact;
    // "ll" is the pin on a dropped pin or a shared place; on a search it is only where the map was.
    const q = url.searchParams.get('q');
    const marked = q == null || /^(dropped pin|marked location)$/i.test(q) || has('address') || has('auid') || has('place-id');
    return marked ? paramPair(url, ['ll']) : null;
  }

  return null; // any other site: its numbers are not ours to interpret
}

export function parseLatLng(text: string): LatLng | null {
  const raw = String(text ?? '').trim();
  // At the length the box cuts off at, the end of a link may be missing — and with it part of a number.
  if (!raw || raw.length >= 4000) return null;
  return /^(https?:\/\/|geo:)/i.test(raw) ? fromLink(raw) : fromText(raw);
}

// A link, with or without its "https://": anything with a scheme, or that starts as a web address with a path.
const LINKISH = /^\s*(?:https?:|geo:)|:\/\/|^\s*(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+\/\S/i;
// Two numbers with two or more decimals each, anywhere in the text.
const TWO_DECIMALS = /[-+]?\d{1,3}[.,]\d{2,}\D+?[-+]?\d{1,3}[.,]\d{2,}/;
// Two readings in degrees, anywhere in the text.
const TWO_DEGREES = /\d\s*[°º][^°º]*\d\s*[°º]/;
// A map code ("849VCWC8+R9"): a position by another name.
const PLUS_CODE = /(?:^|[\s,])[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,}(?:[\s,]|$)/i;

/**
 * Text that is, or hides, a position rather than the name of a place:
 * coordinates in any form read above, a link, a map code. Such text is never
 * a name to publish and never something to hand to a place search. It errs
 * towards yes: a name wrongly taken for a position costs a retyping, and a
 * position wrongly taken for a name is published.
 */
export function looksLikePosition(text: string): boolean {
  const raw = String(text ?? '');
  return LINKISH.test(raw) || TWO_DECIMALS.test(raw) || TWO_DEGREES.test(raw) || PLUS_CODE.test(raw) || parseLatLng(raw) != null;
}
