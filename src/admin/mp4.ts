/**
 * The server's own check on an uploaded video (jpeg.ts does the same for a photograph).
 *
 * A phone's own video file says where it was filmed, sometimes to the metre, and these files
 * are public. The browser never sends one: it makes new files with nothing in them but the
 * pictures and the sound (views/video/prepare.ts). The server doesn't take that on trust.
 *
 * An MP4 is boxes inside boxes, each with a length and a four-letter name. So this is an
 * allow-list, like mdx.ts, in three layers:
 *
 *   - which boxes: the file is `ftyp`, `moov`, `mdat` and nothing else, and inside `moov` each
 *     box may hold only the boxes named in INSIDE below. A place, a camera's name or a title
 *     each need a box of their own, and none of those is on the list.
 *   - what is in them: a listed box is exactly as long as what it holds, and wherever the page
 *     always writes the same thing (zeros, a fixed name) that thing has to be there.
 *   - that they agree: `mdat` is the pictures and sound the tables in `moov` describe, end to
 *     end, with no byte left over. Without that, anything at all could ride along in it.
 *
 * The same check runs in the owners' phones, where a rule that is wrong would stop them adding
 * any video. So each rule is there because Mediabunny, which writes the files, can write
 * nothing else (isobmff-boxes.ts and isobmff-muxer.ts, version 1.66.8). Where the phone's own
 * encoder or its own recording decides, the rule is a loose limit or there is none. Read those
 * two files again before moving to another version; mp4.test.ts has it write some awkward ones.
 *
 * Nothing here is cut out and mended, as jpeg.ts does: the tables say where every frame is, so
 * a file with a box removed no longer plays. It passes whole or not at all.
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
  // `co64` is not here: it takes the place of `stco` in files over 4 GB, and the site stops at 21 MB.
  stbl: ['stsd', 'stts', 'ctts', 'cslg', 'stsc', 'stsz', 'stco', 'stss', 'sgpd', 'sbgp'],
  // How the pictures and the sound are packed: H.264 and AAC, the only two the site makes.
  stsd: ['avc1', 'mp4a'],
  avc1: ['avcC', 'colr', 'pasp', 'btrt'],
  mp4a: ['esds', 'btrt'],
};

/** What each box has to hold: these are written every time. */
const NEEDS: Record<string, readonly string[]> = {
  moov: ['mvhd', 'trak'], trak: ['tkhd', 'mdia'], edts: ['elst'], mdia: ['mdhd', 'hdlr', 'minf'], minf: ['dinf', 'stbl'],
  dinf: ['dref'], dref: ['url '], stbl: ['stsd', 'stts', 'stsc', 'stsz', 'stco'], stsd: [], avc1: ['avcC'], mp4a: ['esds'],
};

/** Bytes of a box's own before the boxes it holds begin. */
const LEAD: Record<string, number> = { dref: 8, stsd: 8, avc1: 78, mp4a: 28 };

/** Ticks to a second in the file's own clock, and the most a track's clock may have. */
const CLOCK = 57_600;
const MAX_CLOCK = 1_000_000;
/** No one step between frames is longer than this many seconds: twice the longest video the site takes. */
const MAX_STEP = 120;
/** Room for the settings the decoders need. The phone's encoder writes them, so these are limits and not sizes: real ones are about 50 and 5 bytes. */
const MAX_AVCC = 256;
const MAX_AAC_SETTINGS = 64;

/** The names Mediabunny gives the two kinds of track. */
const TRACK_NAME: Record<string, string> = { vide: 'MediabunnyVideoHandler', soun: 'MediabunnySoundHandler' };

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
  const type = text(view, at + 4, 4);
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

function text(view: DataView, at: number, length: number): string {
  let s = '';
  for (let i = 0; i < length; i++) s += String.fromCharCode(view.getUint8(at + i));
  return s;
}

function zeros(view: DataView, from: number, to: number): boolean {
  for (let i = from; i < to; i++) if (view.getUint8(i) !== 0) return false;
  return true;
}

/** One track, with every box found in it (each kind comes once). */
interface Track { boxes: Map<string, Box>; kind: string; w: number; h: number; id: number; clock: number }
interface Found { secs: number; made: number; nextId: number; tracks: Track[] }

/** Goes through everything inside `box`, refusing whatever isn't listed, and notes what the later checks need. */
function walk(view: DataView, box: Box, found: Found): void {
  const seen = new Set<string>();
  let at = box.body + (LEAD[box.type] ?? 0);
  if (at > box.end) refuse(DAMAGED);
  if (LEAD[box.type] && !leadRight(view, box, found.tracks.at(-1)!)) refuse(EXTRA);
  while (at < box.end) {
    const child = boxAt(view, at, box.end);
    if (!INSIDE[box.type].includes(child.type)) refuse(EXTRA);
    if (child.end > box.end) refuse(DAMAGED);
    // One of each, but for the tracks themselves: a second copy is somewhere to hide things.
    if (seen.has(child.type) && child.type !== 'trak') refuse(EXTRA);
    seen.add(child.type);

    if (child.type === 'trak') found.tracks.push({ boxes: new Map(), kind: '', w: 0, h: 0, id: 0, clock: 0 });
    found.tracks.at(-1)?.boxes.set(child.type, child);
    if (Object.hasOwn(INSIDE, child.type)) walk(view, child, found);
    else if (!contentsRight(view, child, found)) refuse(EXTRA);
    at = child.end;
  }
  if (NEEDS[box.type].some((t) => !seen.has(t))) refuse(DAMAGED);
}

/** The fixed part at the front of a box that holds others. */
function leadRight(view: DataView, box: Box, track: Track): boolean {
  const b = box.body;
  if (box.type === 'stsd' || box.type === 'dref') return zeros(view, b, b + 4) && view.getUint32(b + 4) === 1; // one of what follows
  if (!zeros(view, b, b + 6) || view.getUint16(b + 6) !== 1) return false;
  if (box.type === 'mp4a') {
    // The number of channels is at 16 and the rate at 24; the sound decides those.
    return track.kind === 'soun' && zeros(view, b + 8, b + 16) && view.getUint16(b + 18) === 16
      && zeros(view, b + 20, b + 24) && zeros(view, b + 26, b + 28);
  }
  const named = view.getUint8(b + 42);
  return track.kind === 'vide'
    && zeros(view, b + 8, b + 24) && view.getUint16(b + 24) === track.w && view.getUint16(b + 26) === track.h
    && view.getUint32(b + 28) === 0x480000 && view.getUint32(b + 32) === 0x480000 && zeros(view, b + 36, b + 40)
    && view.getUint16(b + 40) === 1
    // What wrote the file, as a length and then letters, in a space of 32.
    && named <= 31 && /^Mediabunny v\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(text(view, b + 43, named)) && zeros(view, b + 43 + named, b + 74)
    && view.getUint16(b + 74) === 24 && view.getUint16(b + 76) === 0xffff;
}

/** Whether a box that holds no others is exactly as long as what is in it, and has in it only what the page writes. */
function contentsRight(view: DataView, box: Box, found: Found): boolean {
  const b = box.body;
  const size = box.end - b;
  const track = found.tracks.at(-1);
  if (box.type === 'pasp') return size === 8;
  if (box.type === 'btrt') return size === 12 && zeros(view, b, b + 4);
  if (box.type === 'colr') return size === 11 && text(view, b, 4) === 'nclx' && (view.getUint8(b + 10) & 0x7f) === 0;
  if (box.type === 'avcC') return avcSettingsRight(view, b, box.end);

  // All the rest begin with a version and three bytes of flags.
  if (size < 4) return false;
  const version = view.getUint8(b);
  const flags = view.getUint32(b) & 0xffffff;
  const wantFlags = box.type === 'vmhd' || box.type === 'url ' ? 1 : 0;
  if (box.type === 'tkhd' ? (flags & ~1) !== 2 : flags !== wantFlags) return false; // a track is in the film, and may be on
  const one = version === 1;
  if (box.type === 'ctts' || box.type === 'sgpd' ? !one : version !== 0 && !(one && ['mvhd', 'tkhd', 'mdhd', 'elst'].includes(box.type))) return false;

  /** The time the file was made, twice over: every box that has it says the same. */
  const wide = one ? 8 : 4;
  const time = (at: number) => (one ? long(view, at) : view.getUint32(at));
  const madeRight = () => time(b + 4) === found.made && time(b + 4 + wide) === found.made;
  /** How many rows a table says it has, when it is just as long as that many of `each` bytes. */
  const rows = (each: number, head = 8) => (size >= head && size === head + view.getUint32(b + head - 4) * each ? (size - head) / each : -1);

  switch (box.type) {
    case 'mvhd': {
      if (size !== (one ? 112 : 100)) return false;
      found.made = time(b + 4);
      const at = b + 4 + wide * 2;
      const length = time(at + 4);
      const rest = at + 4 + wide;
      found.secs = length / CLOCK;
      found.nextId = view.getUint32(box.end - 4);
      return madeRight() && view.getUint32(at) === CLOCK
        && view.getUint32(rest) === 0x10000 && view.getUint16(rest + 4) === 0x100 && zeros(view, rest + 6, rest + 16)
        && upright(view, rest + 16) && zeros(view, rest + 52, rest + 76);
    }
    case 'tkhd': {
      if (size !== (one ? 96 : 84) || !track) return false;
      const at = b + 4 + wide * 2;
      const rest = at + 8 + wide;
      track.id = view.getUint32(at);
      // The last eight bytes: width and height, each a whole number and a fraction of 65536.
      const [w, h] = [view.getUint32(box.end - 8), view.getUint32(box.end - 4)];
      track.w = w / 65536;
      track.h = h / 65536;
      // Which layer, the volume and which way up depend on the kind of track, not known yet: see headRight.
      return madeRight() && w % 65536 === 0 && h % 65536 === 0 && zeros(view, at + 4, at + 8) && zeros(view, rest, rest + 10)
        && zeros(view, rest + 14, rest + 16);
    }
    case 'mdhd': {
      if (size !== (one ? 36 : 24) || !track) return false;
      track.clock = view.getUint32(b + 4 + wide * 2);
      // The two bytes before the last two are the sound's language.
      return madeRight() && track.clock > 0 && track.clock <= MAX_CLOCK && zeros(view, box.end - 2, box.end);
    }
    case 'hdlr': {
      if (size < 24 || !track) return false;
      const kind = text(view, b + 8, 4);
      if (!Object.hasOwn(TRACK_NAME, kind)) return false;
      track.kind = kind;
      return text(view, b + 4, 4) === 'mhlr' && zeros(view, b + 12, b + 24) && text(view, b + 24, size - 24) === `${TRACK_NAME[kind]}\0`;
    }
    case 'elst': {
      // Either "wait, then play it all" (two rows) or "start a little way in" (one).
      const each = one ? 20 : 12;
      const n = rows(each);
      if (n !== 1 && n !== 2) return false;
      const start = (row: number) => {
        const at = b + 8 + row * each + wide;
        return one ? Number(view.getBigInt64(at)) : view.getInt32(at);
      };
      for (let i = 0; i < n; i++) if (view.getUint32(b + 8 + i * each + wide * 2) !== 0x10000) return false;
      return n === 1 || (start(0) === -1 && start(1) === 0);
    }
    case 'vmhd': return size === 12 && track?.kind === 'vide' && zeros(view, b + 4, box.end);
    case 'smhd': return size === 8 && track?.kind === 'soun' && zeros(view, b + 4, box.end);
    case 'url ': return size === 4; // any longer and it holds an address
    case 'stts': case 'ctts': return rows(8) >= 0;
    case 'stsc': return rows(12) >= 0;
    case 'stco': case 'stss': return rows(4) >= 0;
    case 'stsz': return size >= 12 && view.getUint32(b + 4) === 0 && rows(4, 12) >= 0; // each has its own size; one size for all is for other kinds of sound
    case 'cslg': return size === 24;
    // AAC needs the packet before to start cleanly. The first has none, and the rest say "one back".
    case 'sgpd': return size === 18 && track?.kind === 'soun' && text(view, b + 4, 4) === 'roll'
      && view.getUint32(b + 8) === 2 && view.getUint32(b + 12) === 1 && view.getInt16(b + 16) === -1;
    case 'sbgp': return track?.kind === 'soun' && text(view, b + 4, 4) === 'roll' && rows(8, 12) === 2;
    case 'esds': return aacSettingsRight(view, b + 4, box.end);
    default: return false;
  }
}

/** The matrix that turns nothing and moves nothing. */
function upright(view: DataView, at: number): boolean {
  const want = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
  return want.every((n, i) => view.getUint32(at + i * 4) === n);
}

/** The rest of a track's header, once it is known whether it is pictures or sound. */
function headRight(view: DataView, track: Track): boolean {
  const at = track.boxes.get('tkhd')!.end - 48; // the volume and a gap, then nine numbers, then width and height
  const sound = track.kind === 'soun';
  if (view.getUint16(at - 2) !== (sound ? 1 : 0) || view.getUint16(at) !== (sound ? 0x100 : 0)) return false;
  if (sound) return upright(view, at + 4) && !track.w && !track.h;
  // When the page has no need to turn or shrink a video, the phone's own nine numbers are passed on.
  // They turn and move a flat picture, so three are fixed; the other six are only kept to sizes a
  // picture could need, which is enough that they can't be letters.
  const n = (i: number) => view.getInt32(at + 4 + i * 4) / 65536;
  return n(2) === 0 && n(5) === 0 && view.getUint32(at + 4 + 32) === 0x40000000
    && [0, 1, 3, 4].every((i) => Math.abs(n(i)) <= 16) && [6, 7].every((i) => Math.abs(n(i)) <= 8192);
}

/** The H.264 settings: a short head, then units that each give their length, which must come out even at the end. */
function avcSettingsRight(view: DataView, start: number, end: number): boolean {
  if (end - start < 7 || end - start > MAX_AVCC || view.getUint8(start) !== 1) return false;
  let at = start + 6;
  /** Steps over `n` units of one type; false if one is something else or runs past the end. */
  const units = (n: number, type: number) => {
    for (let i = 0; i < n; i++) {
      if (at + 3 > end) return false;
      const length = view.getUint16(at);
      if (!length || at + 2 + length > end || (view.getUint8(at + 2) & 0x1f) !== type) return false;
      at += 2 + length;
    }
    return true;
  };
  const first = view.getUint8(start + 5) & 0x1f;
  if (!first || !units(first, 7) || at >= end) return false;
  if (!units(view.getUint8(at++), 8)) return false;
  if (at === end) return true;
  // The better kinds of H.264 add three bytes about colour, and a count of one more type of unit.
  if (at + 4 > end) return false;
  at += 4;
  return units(view.getUint8(at - 1), 13) && at === end;
}

/** The AAC settings: three wrappers, one in another, around the few bytes the decoder needs. */
function aacSettingsRight(view: DataView, start: number, end: number): boolean {
  let at = start;
  /** Reads a wrapper's mark and length; true when it has just the length wanted of it. */
  const opens = (mark: number, length: (left: number) => number) => {
    if (at >= end || view.getUint8(at++) !== mark) return false;
    let n = 0;
    let more = true;
    while (more) {
      if (at >= end || n > end - start) return false;
      const c = view.getUint8(at++);
      n = n * 128 + (c & 0x7f);
      more = (c & 0x80) !== 0;
    }
    return n === length(end - at);
  };
  // Outside: all that is left. Then all but the three bytes that close it. Then the settings alone.
  if (!opens(3, (left) => left) || at + 3 > end || view.getUint16(at) !== 1 || view.getUint8(at + 2) !== 0) return false;
  at += 3;
  if (!opens(4, (left) => left - 3) || at + 13 > end - 3) return false;
  if (view.getUint16(at) !== 0x4015 || !zeros(view, at + 2, at + 5)) return false; // AAC, sound; then its two bit rates
  at += 13;
  if (!opens(5, (left) => left - 3) || end - 3 - at > MAX_AAC_SETTINGS) return false;
  return view.getUint8(end - 3) === 6 && view.getUint8(end - 2) === 1 && view.getUint8(end - 1) === 2;
}

interface Piece { at: number; bytes: number }

/**
 * Checks a track's tables against each other: all of them must be about the same number of
 * frames. Returns where each run of its frames lies in the file.
 */
function piecesOf(view: DataView, track: Track): Piece[] {
  /** A table's numbers: how many rows, and the nth number of a row. */
  const table = (type: string, each: number, head = 8) => {
    const box = track.boxes.get(type);
    return box ? { n: (box.end - box.body - head) / (each * 4), get: (row: number, i = 0) => view.getUint32(box.body + head + (row * each + i) * 4) } : null;
  };
  const sizes = table('stsz', 1, 12)!;
  const places = table('stco', 1)!;
  const runs = table('stsc', 3)!;
  const frames = sizes.n;
  const longest = MAX_STEP * track.clock;

  /** Rows of "this many frames, with this number": none empty, and as many frames in all as there are. */
  const covers = (type: string, head = 8) => {
    const t = table(type, 2, head);
    if (!t) return;
    let sum = 0;
    for (let i = 0; i < t.n; i++) {
      if (t.get(i) < 1) refuse(EXTRA);
      sum += t.get(i);
      if (type !== 'sbgp' && Math.abs(type === 'ctts' ? t.get(i, 1) | 0 : t.get(i, 1)) > longest) refuse(EXTRA);
    }
    if (sum !== frames) refuse(EXTRA);
  };
  covers('stts');
  covers('ctts');
  covers('sbgp', 12);
  const back = table('sbgp', 2, 12);
  // The first packet belongs to no group, and all the others to the one there is.
  if (!back !== !track.boxes.has('sgpd') || (back && (back.get(0) !== 1 || back.get(0, 1) !== 0 || back.get(1, 1) !== 1))) refuse(EXTRA);

  const keys = table('stss', 1);
  for (let i = 0, last = 0; keys && i < keys.n; i++) {
    if (keys.get(i) <= last || keys.get(i) > frames) refuse(EXTRA);
    last = keys.get(i);
  }

  // `cslg` sums up `ctts`, so most of it can be worked out again.
  const summary = table('cslg', 1, 4);
  if (summary) {
    const offsets = table('ctts', 2);
    if (!offsets?.n) return refuse(EXTRA);
    let [least, most] = [Infinity, -Infinity];
    for (let i = 0; i < offsets.n; i++) {
      least = Math.min(least, offsets.get(i, 1) | 0);
      most = Math.max(most, offsets.get(i, 1) | 0);
    }
    const said = [0, 1, 2, 3, 4].map((i) => summary.get(i) | 0);
    if (said[0] !== Math.max(-least, 0) || said[1] !== least || said[2] !== most) refuse(EXTRA);
    if (Math.abs(said[3]) > longest || Math.abs(said[4]) > longest) refuse(EXTRA);
  }

  // Frames are kept in runs. `stsc` says how many are in each run, from one run number to the next.
  if (places.n > frames || runs.n > places.n || (places.n > 0 && !runs.n)) refuse(EXTRA);
  const pieces: Piece[] = [];
  let frame = 0;
  for (let i = 0; i < runs.n; i++) {
    const from = runs.get(i);
    const to = i + 1 < runs.n ? runs.get(i + 1) : places.n + 1;
    const each = runs.get(i, 1);
    if (from !== pieces.length + 1 || to <= from || to > places.n + 1 || !each || runs.get(i, 2) !== 1) refuse(EXTRA);
    if (frame + (to - from) * each > frames) refuse(EXTRA);
    for (let run = from; run < to; run++) {
      let bytes = 0;
      for (let k = 0; k < each; k++) bytes += sizes.get(frame++);
      pieces.push({ at: places.get(run - 1), bytes });
    }
  }
  if (frame !== frames) refuse(EXTRA);
  for (let i = 1; i < pieces.length; i++) if (pieces[i].at < pieces[i - 1].at) refuse(EXTRA);
  return pieces;
}

/** Everything up to and including the header of `mdat`, where the pictures and sound themselves are. */
function check(bytes: Uint8Array): Mp4Facts {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 8) refuse(NOT_VIDEO);

  const ftyp = boxAt(view, 0, bytes.length);
  if (ftyp.type !== 'ftyp') refuse(NOT_VIDEO);
  if (ftyp.end > bytes.length) refuse(DAMAGED);

  const moov = boxAt(view, ftyp.end, bytes.length);
  if (moov.type !== 'moov') refuse(NOT_OURS);
  if (moov.end > bytes.length) refuse(DAMAGED);
  // What kind of file it says it is: the one way of putting it for an MP4 with H.264 in it.
  if (ftyp.end - ftyp.body !== 20 || text(view, ftyp.body, 20) !== 'isom\0\0\x02\0isomavc1mp41') refuse(EXTRA);
  const found: Found = { secs: 0, made: 0, nextId: 0, tracks: [] };
  walk(view, moov, found);

  const mdat = boxAt(view, moov.end, bytes.length);
  if (mdat.type !== 'mdat') refuse(EXTRA);
  if (mdat.end === mdat.body) refuse(DAMAGED);

  const pictures = found.tracks.filter((t) => t.kind === 'vide');
  const sounds = found.tracks.length - pictures.length;
  if (!pictures.length) refuse('there are no pictures in this video');
  // One of each is all the page ever makes; a second set of pictures would be a second video nobody sees.
  if (pictures.length > 1) refuse('the video has more than one set of pictures');
  if (sounds > 1) refuse('the video has more than one sound track');
  if (!found.tracks.every((t) => headRight(view, t))) refuse(EXTRA);
  // Tracks are numbered from 1 as they are added, and the file says what the next would be. A sound track
  // that turned out empty is left out but keeps its number, so the pictures alone can be number 2.
  const ids = new Set(found.tracks.map((t) => t.id));
  if (ids.size < found.tracks.length || found.tracks.some((t) => t.id < 1 || t.id > 2) || found.nextId !== Math.max(...found.tracks.map((t) => t.id)) + 1) refuse(EXTRA);
  // Pictures are packed as pictures, and sound as sound.
  if (found.tracks.some((t) => !t.boxes.has(t.kind === 'vide' ? 'avc1' : 'mp4a') || !t.boxes.has(t.kind === 'vide' ? 'vmhd' : 'smhd'))) refuse(DAMAGED);

  // The runs of every track, laid end to end, are the whole of `mdat`: from its first byte to its last.
  const pieces = found.tracks.flatMap((t) => piecesOf(view, t)).sort((a, b) => a.at - b.at || a.bytes - b.bytes);
  let at = mdat.body;
  for (const p of pieces) {
    if (p.at !== at) refuse(p.at < mdat.body || p.at < at ? DAMAGED : EXTRA);
    at += p.bytes;
  }
  if (at !== mdat.end) refuse(at > mdat.end ? DAMAGED : EXTRA);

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
