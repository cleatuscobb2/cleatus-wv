/**
 * Reads a latitude and longitude out of whatever someone pastes: the two
 * numbers a phone's map shows when a spot is pressed ("21.0285, 105.8542"),
 * the same with compass letters, degrees-minutes-seconds, or a maps link that
 * carries them. Latitude comes first unless the letters say otherwise.
 * Returns null for anything it can't be sure of — never a guess.
 */
export interface LatLng { lat: number; lng: number }

const inRange = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

const NUM = String.raw`[-+]?\d{1,3}(?:[.,]\d+)?`;
/** One coordinate's numbers: degrees, with optional minutes and seconds. */
const BODY = String.raw`(${NUM})\s*(?:°|º|deg)?\s*(?:(\d{1,2}(?:\.\d+)?)\s*['′’]\s*)?(?:(\d{1,2}(?:\.\d+)?)\s*(?:"|″|”|'')\s*)?`;
const L = '([NSEW])';
/** Compass letters in front of both, behind both, or not at all: never a mixture. */
const BEFORE = new RegExp(String.raw`^${L}\s*${BODY}\s*[,;\s]\s*${L}\s*${BODY}$`, 'i');
const AFTER = new RegExp(String.raw`^${BODY}\s*${L}\s*[,;\s]?\s*${BODY}\s*${L}$`, 'i');
const PLAIN = new RegExp(String.raw`^${BODY}\s*[,;\s]\s*${BODY}$`);

function one(mark: string | undefined, deg: string, min: string | undefined, sec: string | undefined) {
  const letter = (mark ?? '').toUpperCase();
  // A decimal comma ("21,0285") only when it can't be the separator: the pattern has already split the pair.
  const d = Number(deg.replace(',', '.'));
  const m = min == null ? 0 : Number(min);
  const s = sec == null ? 0 : Number(sec);
  if (!Number.isFinite(d) || m >= 60 || s >= 60) return null;
  if ((min != null || sec != null) && !Number.isInteger(d)) return null;
  const size = Math.abs(d) + m / 60 + s / 3600;
  const negative = d < 0 || Object.is(d, -0) || deg.trim().startsWith('-');
  if (letter && negative) return null; // "-21 S" says it twice, and nobody means that
  const value = letter === 'S' || letter === 'W' || negative ? -size : size;
  return { value, axis: letter === 'N' || letter === 'S' ? 'lat' : letter === 'E' || letter === 'W' ? 'lng' : null };
}

export function parseLatLng(text: string): LatLng | null {
  const raw = String(text ?? '').trim();
  if (!raw || raw.length > 400) return null;

  // A maps link: Google's "@lat,lng", "!3dlat!4dlng" and "q=lat,lng"; OpenStreetMap's "mlat=&mlon=" and "#map=z/lat/lng"; "geo:lat,lng".
  if (/^(https?:\/\/|geo:)/i.test(raw)) {
    const tries: RegExp[] = [
      /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/,
      /[?&](?:q|query|ll|center|destination)=(?:loc:)?(-?\d{1,2}(?:\.\d+)?)(?:,|%2C)\s*(-?\d{1,3}(?:\.\d+)?)/i,
      /[?&]mlat=(-?\d{1,2}(?:\.\d+)?)&mlon=(-?\d{1,3}(?:\.\d+)?)/i,
      /@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/,
      /#map=\d+(?:\.\d+)?\/(-?\d{1,2}(?:\.\d+)?)\/(-?\d{1,3}(?:\.\d+)?)/,
      /^geo:(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/i,
    ];
    for (const re of tries) {
      const m = raw.match(re);
      if (m && inRange(Number(m[1]), Number(m[2]))) return { lat: Number(m[1]), lng: Number(m[2]) };
    }
    return null;
  }

  // "21,0285 105,8542" is a pair of decimal commas; "21.0285,105.8542" is a comma between two numbers.
  const tidy = raw.replace(/^\(|\)$/g, '').replace(/\s+/g, ' ');
  let a: ReturnType<typeof one> = null;
  let b: ReturnType<typeof one> = null;
  let m: RegExpMatchArray | null;
  if ((m = tidy.match(BEFORE))) { a = one(m[1], m[2], m[3], m[4]); b = one(m[5], m[6], m[7], m[8]); }
  else if ((m = tidy.match(AFTER))) { a = one(m[4], m[1], m[2], m[3]); b = one(m[8], m[5], m[6], m[7]); }
  else if ((m = tidy.match(PLAIN))) { a = one(undefined, m[1], m[2], m[3]); b = one(undefined, m[4], m[5], m[6]); }
  if (!a || !b) return null;
  if (a.axis && a.axis === b.axis) return null;
  // Letters decide the order; without them, latitude is first.
  const swap = a.axis === 'lng' || b.axis === 'lat';
  const lat = swap ? b.value : a.value;
  const lng = swap ? a.value : b.value;
  return inRange(lat, lng) ? { lat, lng } : null;
}
