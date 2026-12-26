/**
 * The server's own check on an uploaded video (jpeg.ts does the same for a photograph).
 *
 * A phone's own video file says where it was filmed, sometimes to the metre, and these files
 * are public. The browser never sends one: it makes new files with nothing in them but the
 * pictures and the sound (views/video/prepare.ts). The server doesn't take that on trust.
 *
 * An MP4 is boxes inside boxes, each with a length and a four-letter name. So this is an
 * allow-list, like mdx.ts: the file is `ftyp`, `moov`, `mdat` and nothing else, and inside
 * `moov` each box may hold only the boxes named in INSIDE below. One nobody has listed is
 * refused, whatever it is for. A place, a camera's name or a title each need a box of their
 * own, and none of those is on the list. Where a listed box's length follows from what is in
 * it, the length has to be exactly that, so nothing can be tucked in behind.
 *
 * Nothing here is cut out and mended, as jpeg.ts does: the tables in `moov` say where every
 * frame is, so a file with a box removed no longer plays. It passes whole or not at all.
 *
 * Pure (Uint8Array and DataView only), because the browser runs this same check before it
 * uploads.
 */

export interface Mp4Facts {
  /** The whole file's length in bytes, even when only its first part was looked at. */
  total: number;
  w: number;
  h: number;
  secs: number;
  sound: boolean;
}

/** Why a video file is refused, in words fit to show beside its name. */
export class Mp4Error extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'Mp4Error';
  }
}

const NOT_VIDEO = 'this isn’t a video file the site can use';
const DAMAGED = 'the video file is damaged or incomplete';
const EXTRA = 'the video file carries something besides its pictures and sound, so the site won’t take it';
const NOT_OURS = 'the video file isn’t put together the way this page makes them';

const refuse = (why: string): never => { throw new Mp4Error(why); };

/** What each box may hold. A box that isn't a key here holds no others. */
const INSIDE: Record<string, readonly string[]> = {
  moov: ['mvhd', 'trak'],
  trak: ['tkhd', 'edts', 'mdia'],
  edts: ['elst'],
  mdia: ['mdhd', 'hdlr', 'minf'],
  minf: ['vmhd', 'smhd', 'dinf', 'stbl'],
  dinf: ['dref'],
  dref: ['url '],
  stbl: ['stsd', 'stts', 'stsc', 'stsz', 'stco', 'co64', 'stss', 'ctts', 'sgpd', 'sbgp'],
  // How the pictures and the sound are packed: H.264 and AAC, the only two the site makes.
  stsd: ['avc1', 'mp4a'],
  avc1: ['avcC', 'colr', 'pasp', 'btrt'],
  mp4a: ['esds', 'btrt'],
};

/** Bytes of a box's own before the boxes it holds begin. */
const LEAD: Record<string, number> = { dref: 8, stsd: 8, avc1: 78, mp4a: 28 };

/** Room for the settings a decoder needs, and for a handler's short name. Real ones are well under 100 bytes. */
const MAX_LOOSE = 512;
const MAX_NAME = 64;
const MAX_FTYP = 64;

interface Box {
  type: string;
  /** Where its contents start and where it ends. The end can be past the bytes in hand (see checkFirst). */
  body: number;
  end: number;
}

/** Reads one box's header at `at`, which must lie inside `limit`. */
function boxAt(view: DataView, at: number, limit: number): Box {
  if (at + 8 > limit) refuse(DAMAGED);
  let size = view.getUint32(at);
  let head = 8;
  const type = String.fromCharCode(view.getUint8(at + 4), view.getUint8(at + 5), view.getUint8(at + 6), view.getUint8(at + 7));
  if (size === 1) { // a long box gives its length in the next eight bytes instead
    if (at + 16 > limit) refuse(DAMAGED);
    size = long(view, at + 8);
    head = 16;
  }
  // 0 means "to the end of the file". The site's files never say that, and it can't be added up.
  if (size < head) refuse(DAMAGED);
  return { type, body: at + head, end: at + size };
}

function long(view: DataView, at: number): number {
  const n = view.getUint32(at) * 2 ** 32 + view.getUint32(at + 4);
  return Number.isSafeInteger(n) ? n : refuse(DAMAGED);
}

interface Track { kind: string; w: number; h: number }
interface Found { secs: number; tracks: Track[] }

/** Whether a box that holds no others is exactly as long as what it says it has in it. */
function rightLength(view: DataView, box: Box): boolean {
  const size = box.end - box.body;
  /** A number from the box's contents, or -1 (which no length matches) when it is too short to have one. */
  const u32 = (at: number) => (at + 4 <= size ? view.getUint32(box.body + at) : -1);
  const version = size > 0 ? view.getUint8(box.body) : -1;
  const byVersion = (zero: number, one: number) => size === (version === 0 ? zero : version === 1 ? one : -1);
  const table = (each: number) => u32(4) >= 0 && size === 8 + u32(4) * each;
  switch (box.type) {
    case 'mvhd': return byVersion(100, 112);
    case 'tkhd': return byVersion(84, 96);
    case 'mdhd': return byVersion(24, 36);
    case 'elst': return table(version === 1 ? 20 : 12);
    case 'vmhd': return size === 12;
    case 'smhd': return size === 8;
    case 'url ': return size === 4; // any longer and it holds an address
    case 'stts': case 'ctts': return table(8);
    case 'stsc': return table(12);
    case 'stco': case 'stss': return table(4);
    case 'co64': return table(8);
    case 'stsz': return u32(8) >= 0 && size === 12 + (u32(4) === 0 ? u32(8) * 4 : 0);
    case 'sgpd': return version === 1 && u32(12) >= 0 && u32(8) > 0 && size === 16 + u32(8) * u32(12);
    case 'sbgp': return version === 0 && u32(8) >= 0 && size === 12 + u32(8) * 8;
    case 'pasp': return size === 8;
    case 'btrt': return size === 12;
    case 'colr': return size === 11;
    case 'hdlr': return size >= 24 && size <= 24 + MAX_NAME;
    case 'avcC': case 'esds': return size > 0 && size <= MAX_LOOSE;
    default: return false;
  }
}

/** Goes through everything inside `box`, refusing whatever isn't listed, and notes the few facts the site keeps. */
function walk(view: DataView, box: Box, found: Found): void {
  const seen = new Set<string>();
  let at = box.body + (LEAD[box.type] ?? 0);
  if (at > box.end) refuse(DAMAGED);
  while (at < box.end) {
    const child = boxAt(view, at, box.end);
    if (!INSIDE[box.type].includes(child.type)) refuse(EXTRA);
    if (child.end > box.end) refuse(DAMAGED);
    // One of each, but for the tracks themselves: a second copy is somewhere to hide things.
    if (seen.has(child.type) && child.type !== 'trak') refuse(EXTRA);
    seen.add(child.type);

    if (child.type === 'trak') found.tracks.push({ kind: '', w: 0, h: 0 });
    if (Object.hasOwn(INSIDE, child.type)) walk(view, child, found);
    else {
      if (!rightLength(view, child)) refuse(EXTRA);
      note(view, child, found);
    }
    at = child.end;
  }
}

function note(view: DataView, box: Box, found: Found): void {
  const track = found.tracks.at(-1);
  if (box.type === 'mvhd') {
    const one = view.getUint8(box.body) === 1;
    const perSecond = view.getUint32(box.body + (one ? 20 : 12));
    const length = one ? long(view, box.body + 24) : view.getUint32(box.body + 16);
    // All ones is how a file says it doesn't know.
    found.secs = perSecond && (one || length !== 0xffffffff) ? length / perSecond : 0;
  } else if (box.type === 'tkhd' && track) {
    // The last eight bytes: width and height, each a whole number and a fraction of 65536.
    track.w = Math.round(view.getUint32(box.end - 8) / 65536);
    track.h = Math.round(view.getUint32(box.end - 4) / 65536);
  } else if (box.type === 'hdlr' && track) {
    track.kind = String.fromCharCode(...[8, 9, 10, 11].map((i) => view.getUint8(box.body + i)));
  }
}

/** Everything up to and including the header of `mdat`, where the pictures and sound themselves are. */
function check(bytes: Uint8Array): Mp4Facts {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 8) refuse(NOT_VIDEO);

  const ftyp = boxAt(view, 0, bytes.length);
  if (ftyp.type !== 'ftyp') refuse(NOT_VIDEO);
  if (ftyp.end > bytes.length) refuse(DAMAGED);
  if (ftyp.end > MAX_FTYP) refuse(EXTRA);

  const moov = boxAt(view, ftyp.end, bytes.length);
  if (moov.type !== 'moov') refuse(NOT_OURS);
  if (moov.end > bytes.length) refuse(DAMAGED);
  const found: Found = { secs: 0, tracks: [] };
  walk(view, moov, found);

  const mdat = boxAt(view, moov.end, bytes.length);
  if (mdat.type !== 'mdat') refuse(EXTRA);
  if (mdat.end === mdat.body) refuse(DAMAGED);

  if (found.tracks.some((t) => t.kind !== 'vide' && t.kind !== 'soun')) refuse(EXTRA);
  const pictures = found.tracks.filter((t) => t.kind === 'vide');
  const sounds = found.tracks.length - pictures.length;
  if (!pictures.length) refuse('there are no pictures in this video');
  // One of each is all the page ever makes; a second set of pictures would be a second video nobody sees.
  if (pictures.length > 1) refuse('the video has more than one set of pictures');
  if (sounds > 1) refuse('the video has more than one sound track');
  const { w, h } = pictures[0];
  if (!w || !h || !(found.secs > 0)) refuse(DAMAGED);
  return { total: mdat.end, w, h, secs: found.secs, sound: sounds === 1 };
}

/** A complete file. Throws `Mp4Error` unless it is exactly what the site makes. */
export function checkWhole(bytes: Uint8Array): Mp4Facts {
  const facts = check(bytes);
  if (facts.total > bytes.length) refuse(DAMAGED);
  if (facts.total < bytes.length) refuse(EXTRA); // something after the end
  return facts;
}

/**
 * The first part of a file too big to send at once. Everything that could say where or by
 * whom is at the front, so this sees all of it; `total` is how long the whole should be.
 */
export function checkFirst(bytes: Uint8Array): Mp4Facts {
  const facts = check(bytes);
  if (facts.total < bytes.length) refuse(EXTRA);
  return facts;
}
