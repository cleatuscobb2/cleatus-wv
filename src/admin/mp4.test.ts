import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BufferTarget, EncodedAudioPacketSource, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output } from 'mediabunny';
import { Mp4Error, checkFirst, checkWhole } from './mp4.ts';

const file = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/video/${name}`, import.meta.url)));
const full = file('full.mp4');
const clip = file('clip.mp4');
const phone = file('phone-original.mp4');

const cat = (...parts: (Uint8Array | number[])[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));
const zeros = (n: number) => new Array<number>(n).fill(0);
const box = (type: string, ...body: (Uint8Array | number[])[]) => {
  const b = cat(...body);
  return cat(u32(b.length + 8), ascii(type), b);
};
/** The same box with its length written the long way, in eight bytes. */
const longBox = (type: string, ...body: (Uint8Array | number[])[]) => {
  const b = cat(...body);
  return cat(u32(1), ascii(type), u32(0), u32(b.length + 16), b);
};

// The smallest file that passes, built by hand so each test can spoil one thing.
const FLAT = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].flatMap(u32);
const ftyp = box('ftyp', ascii('isom'), u32(512), ascii('isomavc1mp41'));
const mvhd = (next = 2) => box('mvhd', zeros(12), u32(57_600), u32(144_000), u32(0x10000), [1, 0], zeros(10), FLAT, zeros(24), u32(next));
const mvhd1 = box('mvhd', [1, 0, 0, 0], zeros(16), u32(57_600), u32(0), u32(144_000), u32(0x10000), [1, 0], zeros(10), FLAT, zeros(24), u32(2));
interface Parts { id?: number; at?: number; name?: string; matrix?: number[]; extra?: Uint8Array[]; deep?: Uint8Array[]; beside?: Uint8Array[]; entry?: Uint8Array }
const AVCC = box('avcC', [1, 66, 0, 30, 255, 225, 0, 4, 0x67, 1, 2, 3, 1, 0, 2, 0x68, 1]);
const ESDS = box('esds', zeros(4), [3, 24, 0, 1, 0, 4, 16, 0x40, 0x15], zeros(11), [5, 1, 0x12], [6, 1, 2]);
const TOOL = 'Mediabunny v1.66.8';
/** One track of two frames, a byte each, which lie at `at`. */
const trak = (kind: 'vide' | 'soun' = 'vide', { id = 1, at = 0, name, matrix = FLAT, extra = [], deep = [], beside = [], entry }: Parts = {}) => {
  const v = kind === 'vide';
  const made = entry ?? (v
    ? box('avc1', zeros(6), [0, 1], zeros(16), [320 >> 8, 320 & 255, 0, 180], u32(0x480000), u32(0x480000), zeros(4), [0, 1],
      [TOOL.length], ascii(TOOL), zeros(31 - TOOL.length), [0, 24, 255, 255], AVCC, ...beside)
    : box('mp4a', zeros(6), [0, 1], zeros(8), [0, 2, 0, 16], zeros(4), [0xbb, 0x80, 0, 0], ESDS, ...beside));
  return box('trak',
    box('tkhd', [0, 0, 0, 3], zeros(8), u32(id), zeros(4), u32(144_000), zeros(8), v ? zeros(6) : [0, 0, 0, 1, 1, 0], zeros(2), matrix, u32(v ? 320 * 65536 : 0), u32(v ? 180 * 65536 : 0)),
    box('mdia',
      box('mdhd', zeros(12), u32(48_000), u32(120_000), [0x55, 0xc4, 0, 0]),
      box('hdlr', zeros(4), ascii('mhlr' + kind), zeros(12), ascii(name ?? (v ? 'MediabunnyVideoHandler' : 'MediabunnySoundHandler')), [0]),
      box('minf', v ? box('vmhd', [0, 0, 0, 1], zeros(8)) : box('smhd', zeros(8)),
        box('dinf', box('dref', zeros(4), u32(1), box('url ', [0, 0, 0, 1]))),
        box('stbl', box('stsd', zeros(4), u32(1), made), box('stts', zeros(4), u32(1), u32(2), u32(60_000)),
          box('stsc', zeros(4), u32(1), u32(1), u32(2), u32(1)), box('stsz', zeros(8), u32(2), u32(1), u32(1)), box('stco', zeros(4), u32(1), u32(at)), ...deep))),
    ...extra);
};
/** Everything in one `moov`, with each `trak` told where its two frames landed. */
const moovOf = (parts: (at: (n: number) => number) => Uint8Array[], heads = 16) => {
  const size = box('moov', ...parts(() => 0)).length;
  return parts((n) => ftyp.length + size + heads + n * 2);
};
const film = (o: Parts = {}, ...more: Uint8Array[]) => cat(ftyp, box('moov', ...moovOf((at) => [mvhd(), trak('vide', { at: at(0), ...o }), ...more], 8)), box('mdat', [1, 2]));
const withSound = (o: Parts = {}) => cat(ftyp, box('moov', ...moovOf((at) => [mvhd(3), trak('vide', { at: at(0) }), trak('soun', { id: 2, at: at(1), ...o })], 8)), box('mdat', [1, 2, 3, 4]));
/** For tests where it makes no difference where the frames lie. */
const movie = (...moov: Uint8Array[]) => cat(ftyp, box('moov', ...moov), box('mdat', [1, 2]));

const refused = (bytes: Uint8Array, what = '') => {
  assert.throws(() => checkWhole(bytes), Mp4Error, `whole: ${what}`);
  assert.throws(() => checkFirst(bytes), Mp4Error, `first: ${what}`);
};

test('a full video made by the browser passes, and its facts are read', () => {
  assert.deepEqual(checkWhole(full), { total: full.length, w: 320, h: 180, secs: checkWhole(full).secs, sound: true });
  assert.ok(Math.abs(checkWhole(full).secs - 2) < 0.1, `${checkWhole(full).secs}`);
});

test('a clip made by the browser passes, and has no sound', () => {
  const facts = checkWhole(clip);
  assert.equal(facts.sound, false);
  assert.equal(facts.total, clip.length);
});

test('a phone’s own file is refused', () => {
  refused(phone);
  // Even put in the right order, for what it carries: ftyp, moov, mdat.
  const at = (type: string) => Buffer.from(phone).indexOf(type, 0, 'latin1') - 4;
  const size = (start: number) => new DataView(phone.buffer, phone.byteOffset).getUint32(start);
  const take = (type: string) => phone.subarray(at(type), at(type) + size(at(type)));
  refused(cat(take('ftyp'), take('moov'), take('mdat')), 'in order');
});

test('the first part of a video is enough to check it, wherever it is cut', () => {
  const headers = Buffer.from(full).indexOf('mdat', 0, 'latin1') + 4;
  for (const n of [headers, headers + 1, 5000, 100_000, full.length - 1, full.length]) {
    assert.deepEqual(checkFirst(full.subarray(0, n)), checkWhole(full), `first ${n} bytes`);
  }
  for (const n of [0, 7, 28, 40, 1000, headers - 9, headers - 1]) {
    assert.throws(() => checkFirst(full.subarray(0, n)), Mp4Error, `first ${n} bytes`);
  }
});

test('a view into a larger buffer is read from its own start', () => {
  const inside = cat(zeros(13), full, zeros(9)).subarray(13, 13 + full.length);
  assert.deepEqual(checkWhole(inside), checkWhole(full));
});

test('a cut-off file is not a whole one', () => {
  assert.throws(() => checkWhole(full.subarray(0, full.length - 1)), Mp4Error);
});

test('the smallest good file passes, in both ways of writing its length and time', () => {
  const want = { w: 320, h: 180, secs: 2.5, sound: false };
  assert.deepEqual(checkWhole(film()), { ...want, total: film().length });
  assert.equal(checkWhole(withSound()).sound, true);
  const later = cat(ftyp, box('moov', ...moovOf((at) => [mvhd1, trak('vide', { at: at(0) })], 8)), box('mdat', [1, 2]));
  assert.equal(checkWhole(later).secs, 2.5);
  const long = cat(ftyp, longBox('moov', ...moovOf((at) => [mvhd(), trak('vide', { at: at(0) })], 24)), longBox('mdat', [1, 2]));
  assert.deepEqual(checkWhole(long), { ...want, total: long.length });
});

test('hidden data inside the headers is refused at any depth', () => {
  for (const type of ['udta', 'meta', 'uuid', 'free', 'skip', 'loci', 'co64', '\u00a9xyz', 'mvex', 'iods', 'constructor', '__proto__'.slice(0, 4)]) {
    const extra = box(type, ascii('+21.0285+105.8542/'));
    refused(film({}, extra), `${type} in moov`);
    refused(film({ extra: [extra] }), `${type} in trak`);
    refused(film({ deep: [extra] }), `${type} in stbl`);
    refused(film({ beside: [extra] }), `${type} beside the picture settings`);
  }
  refused(film({ entry: box('mebx', ascii('+21.0285+105.8542/')) }), 'another kind of track');
  refused(film({ deep: [box('stts', zeros(4), u32(1), u32(2), u32(60_000))] }), 'two of a kind');
  refused(film({ name: 'x'.repeat(22) }), 'another name');
  refused(film({}, trak('meta' as 'vide', { id: 2 })), 'a track that is neither pictures nor sound');
});

test('the file is ftyp, moov, mdat, in that order, with nothing before, between or after', () => {
  const good = film();
  const at = good.length - 10;
  const [moov, mdat] = [good.subarray(ftyp.length, at), good.subarray(at)];
  refused(cat(good, box('free')), 'after');
  refused(cat(good, [0]), 'one byte after');
  refused(cat(ftyp, mdat, moov), 'moov last');
  refused(cat(ftyp, box('free'), moov, mdat), 'between');
  refused(cat(ftyp, moov, box('uuid', zeros(16)), mdat), 'before mdat');
  refused(cat(moov, mdat), 'no ftyp');
  refused(cat(ftyp, moov), 'no mdat');
  refused(cat(ftyp, moov, box('mdat')), 'an empty mdat');
  refused(cat(ftyp, moov, box('mdat', [1])), 'an mdat too short for its frames');
  refused(cat(ftyp, moov, box('mdat', [1, 2, 3])), 'an mdat with a byte over');
});

test('a file cut inside its frames is only right for a first part', () => {
  const short = withSound().subarray(0, -3);
  assert.throws(() => checkWhole(short), Mp4Error);
  assert.equal(checkFirst(short).total, short.length + 3);
});

test('tracks: one of pictures, at most one of sound', () => {
  refused(movie(mvhd()), 'no tracks');
  const at = (kinds: ('vide' | 'soun')[]) => cat(ftyp, box('moov', ...moovOf((n) => [mvhd(kinds.length + 1), ...kinds.map((k, i) => trak(k, { id: i + 1, at: n(i) }))], 8)), box('mdat', new Array(kinds.length * 2).fill(1)));
  assert.equal(checkWhole(at(['vide', 'soun'])).sound, true);
  assert.equal(checkWhole(at(['soun', 'vide'])).sound, true);
  refused(at(['soun']), 'only sound');
  refused(at(['vide', 'soun', 'soun']), 'two of sound');
  refused(at(['vide', 'vide']), 'two of pictures');
  // A sound track with nothing in it is left out of the file, but had its number.
  const second = cat(ftyp, box('moov', ...moovOf((n) => [mvhd(3), trak('vide', { id: 2, at: n(0) })], 8)), box('mdat', [1, 2]));
  assert.equal(checkWhole(second).sound, false);
});

test('lengths that lie are refused, and nothing is read outside the file', () => {
  const good = film();
  const at = good.length - 10;
  const [moov, mdat] = [good.subarray(ftyp.length, at), good.subarray(at)];
  for (const size of [0, 1, 2, 7, 0xffffffff]) {
    refused(cat(ftyp, u32(size), moov.subarray(4), mdat), `moov says ${size}`);
    refused(cat(u32(size), ftyp.subarray(4), moov, mdat), `ftyp says ${size}`);
    refused(film({}, cat(u32(size), ascii('trak'))), `a trak says ${size}`);
  }
  refused(cat(ftyp, moov, u32(0), ascii('mdat'), [1, 2]), 'mdat to the end');
  refused(cat(ftyp, moov, u32(1), ascii('mdat'), u32(0xffffffff), u32(0xffffffff)), 'a length past counting');
  // Every short cut and every single damaged byte of the headers: refused or read, never anything else.
  const headers = full.slice(0, 1900);
  for (let i = 0; i < headers.length; i++) {
    for (const change of [0, 1, 0x7f, 0xff]) {
      const bad = headers.slice();
      bad[i] = change;
      try { checkFirst(bad); } catch (e) { assert.ok(e instanceof Mp4Error, `byte ${i}: ${e}`); }
    }
    assert.throws(() => checkWhole(headers.subarray(0, i)), Mp4Error);
  }
});

test('garbage and nothing at all are refused', () => {
  refused(new Uint8Array(0), 'empty');
  refused(new Uint8Array(4), 'four bytes');
  refused(new Uint8Array(5000), 'zeros');
  refused(new Uint8Array(5000).fill(0xff), 'ones');
  refused(cat([0xff, 0xd8, 0xff, 0xe0], zeros(100)), 'a photograph');
});

test('a refusal is in plain words', () => {
  for (const bad of [phone, new Uint8Array(0), movie(mvhd()), film({}, box('udta')), film({ name: 'x' }), cat(full, [0])]) {
    try { checkWhole(bad); assert.fail('passed'); } catch (e) {
      assert.ok(e instanceof Mp4Error);
      assert.doesNotMatch(e.message, /box|moov|mdat|ftyp|udta|trak|atom|sample|chunk/i);
    }
  }
});

// ---- words hidden in a real file ----
// full.mp4 taken apart, one box changed, and put together again with every length and place set
// right, so that the only thing wrong with it is what was hidden.

interface Node { type: string; lead: Uint8Array; kids: Node[] }
const LEADS: Record<string, number> = { moov: 0, trak: 0, edts: 0, mdia: 0, minf: 0, dinf: 0, stbl: 0, dref: 8, stsd: 8, avc1: 78, mp4a: 28 };
const parse = (b: Uint8Array): Node[] => {
  const out: Node[] = [];
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let at = 0; at < b.length;) {
    const end = at + view.getUint32(at);
    const type = String.fromCharCode(...b.subarray(at + 4, at + 8));
    const body = b.subarray(at + 8, end);
    const lead = LEADS[type];
    out.push({ type, lead: (lead == null ? body : body.subarray(0, lead)).slice(), kids: lead == null ? [] : parse(body.subarray(lead)) });
    at = end;
  }
  return out;
};
const write = (n: Node): Uint8Array => box(n.type, n.lead, ...n.kids.map(write));
const all = (nodes: Node[], type: string): Node[] => nodes.flatMap((n) => [...(n.type === type ? [n] : []), ...all(n.kids, type)]);
const words = (n: number) => ascii('+21.0285+105.8542/ Apple iPhone 15 Pro '.repeat(Math.ceil(n / 39)).slice(0, n));

/** `full` with `change` made to it. Every run of frames is moved along by however much the headers grew. */
function changed(change: (file: Node[]) => void, original = full): Uint8Array {
  const file = parse(original);
  const front = (f: Node[]) => f.slice(0, 2).reduce((n, b) => n + write(b).length, 0);
  const before = front(file);
  const places = all(file, 'stco');
  change(file);
  const moved = front(file) - before;
  for (const p of places) {
    const view = new DataView(p.lead.buffer);
    for (let i = 8; i + 4 <= p.lead.length; i += 4) view.setUint32(i, view.getUint32(i) + moved);
  }
  return cat(...file.map(write));
}
/** Changes one box: the first of its type, or the nth. */
const swap = (type: string, to: (old: Uint8Array) => Uint8Array | number[], nth = 0) => changed((f) => { const n = all(f, type)[nth]; n.lead = new Uint8Array(to(n.lead)); });
/** Adds a box to the first track's tables. */
const add = (type: string, body: number[]) => changed((f) => { all(f, 'stbl')[0].kids.push({ type, lead: new Uint8Array(body), kids: [] }); });
const over = (old: Uint8Array, at: number, put: number[]) => { const b = old.slice(); b.set(put, at); return b; };

test('a file taken apart and put together again is the same file, and passes', () => {
  assert.deepEqual(changed(() => {}), full);
  // And with the tables made longer, which moves every frame along: the pieces below are refused for what they hold.
  const longer = swap('stts', (old) => {
    const [n, step] = [new DataView(old.buffer).getUint32(8), old.slice(12, 16)];
    return cat(zeros(4), u32(n), ...Array.from({ length: n }, () => cat(u32(1), step)));
  });
  assert.ok(longer.length > full.length);
  assert.equal(checkWhole(longer).total, longer.length);
});

test('words hidden in any table are refused', () => {
  const table = (each: number, n = 96_000) => [...zeros(4), ...u32(n / each), ...words(n)];
  for (const [type, each] of [['stts', 8], ['stsc', 12], ['stco', 4]] as const) refused(swap(type, () => table(each)), type);
  refused(swap('stsz', () => [...zeros(8), ...u32(1000), ...words(4000)]), 'stsz');
  refused(changed((f) => { for (const b of all(f, 'stbl')) b.kids = b.kids.filter((k) => k.type !== 'stss'); all(f, 'stbl')[0].kids.push({ type: 'stss', lead: new Uint8Array(table(4)), kids: [] }); }), 'stss');
  refused(add('ctts', [1, 0, 0, 0, ...table(8).slice(4)]), 'ctts');
  refused(add('co64', table(8)), 'co64');
  refused(add('sgpd', [1, 0, 0, 0, ...ascii('zzzz'), ...u32(100_000), ...u32(1), ...words(100_000)]), 'sgpd');
  refused(add('sbgp', [...zeros(4), ...ascii('roll'), ...u32(1000), ...words(8000)]), 'sbgp');
  // The sound track has real ones of these two.
  refused(swap('sgpd', () => [1, 0, 0, 0, ...ascii('roll'), ...u32(100_000), ...u32(1), ...words(100_000)]), 'one long sgpd entry');
  refused(swap('sgpd', () => [1, 0, 0, 0, ...ascii('roll'), ...u32(2), ...u32(500), ...words(1000)]), 'many sgpd entries');
  refused(swap('sgpd', (old) => over(old, 4, words(4))), 'another sgpd grouping');
  refused(swap('sbgp', () => [...zeros(4), ...ascii('roll'), ...u32(1000), ...words(8000)]), 'the sound’s sbgp');
  const elst = (n: number) => changed((f) => {
    const t = all(f, 'trak')[0];
    t.kids = t.kids.filter((k) => k.type !== 'edts');
    t.kids.splice(1, 0, { type: 'edts', lead: new Uint8Array(0), kids: [{ type: 'elst', lead: new Uint8Array([...zeros(4), ...u32(n), ...words(n * 12)]), kids: [] }] });
  });
  for (const n of [1, 2, 3, 1000]) refused(elst(n), `elst of ${n}`);
});

test('words hidden in the fixed boxes are refused', () => {
  refused(swap('ftyp', () => [...ascii('isom'), ...u32(512), ...words(48)]), 'ftyp brands');
  refused(swap('ftyp', (old) => over(old, 4, words(4))), 'ftyp version');
  refused(swap('hdlr', (old) => cat(old.subarray(0, 24), words(39), [0])), 'a name');
  refused(swap('hdlr', (old) => cat(old, words(39))), 'after the name');
  refused(swap('hdlr', (old) => over(old, 12, words(12))), 'before the name');
  refused(swap('mvhd', (old) => over(old, 72, words(24))), 'mvhd');
  refused(swap('mvhd', (old) => over(old, 4, words(8))), 'the time it was made, unlike the others');
  refused(swap('tkhd', (old) => over(old, 24, words(8))), 'tkhd');
  refused(swap('tkhd', (old) => over(old, 40, words(36))), 'which way up');
  refused(swap('tkhd', (old) => over(old, 40, words(36)), 1), 'which way up, for sound');
  refused(swap('tkhd', (old) => over(old, 76, words(8)), 1), 'a size, for sound');
  refused(swap('vmhd', (old) => over(old, 4, words(8))), 'vmhd');
  refused(swap('smhd', (old) => over(old, 4, words(4))), 'smhd');
  refused(swap('url ', (old) => cat(old, words(39))), 'an address');
  refused(swap('avc1', (old) => over(old, 43, words(31))), 'what wrote it');
  refused(swap('avc1', (old) => over(old, 62, words(12))), 'after what wrote it');
  refused(swap('avc1', (old) => over(old, 8, words(16))), 'avc1');
  refused(swap('mp4a', (old) => over(old, 8, words(8))), 'mp4a');
  for (const n of [39, 256, 512, 5000]) refused(swap('avcC', () => words(n)), `avcC of ${n}`);
  refused(swap('avcC', (old) => cat(old, words(39))), 'after the picture settings');
  for (const n of [39, 512]) refused(swap('esds', () => [...zeros(4), ...words(n)]), `esds of ${n}`);
  refused(swap('esds', (old) => cat(old, words(39))), 'after the sound settings');
});

test('tables that disagree about the frames are refused, however small the lie', () => {
  const nudge = (type: string, at: number, by: number, nth = 0) => swap(type, (old) => {
    const b = old.slice();
    const view = new DataView(b.buffer);
    view.setUint32(at, view.getUint32(at) + by);
    return b;
  }, nth);
  for (const by of [1, -1]) {
    refused(nudge('stts', 8, by), 'stts');
    refused(nudge('sbgp', 20, by), 'sbgp');
    refused(nudge('stsc', 12, by), 'stsc');
    refused(nudge('stsz', 12, by), 'stsz');
    refused(nudge('stco', 8, by), 'stco');
  }
  const keys = (...list: number[]) => changed((f) => {
    const t = all(f, 'stbl')[0];
    t.kids = [...t.kids.filter((k) => k.type !== 'stss'), { type: 'stss', lead: new Uint8Array([...zeros(4), ...u32(list.length), ...list.flatMap(u32)]), kids: [] }];
  });
  const count = new DataView(all(parse(full), 'stsz')[0].lead.buffer).getUint32(8);
  checkWhole(keys(1, 2, count));
  for (const list of [[0], [2, 2], [3, 1], [1, count + 1]]) refused(keys(...list), `key frames ${list}`);
  refused(swap('sgpd', () => [1, 0, 0, 0, ...ascii('roll'), ...u32(2), ...u32(2), 255, 255, 255, 255]), 'two sgpd entries');
  refused(swap('tkhd', (old) => over(old, 16, words(4))), 'a gap in tkhd');
  refused(swap('avc1', (old) => over(old, 43, words(18))), 'as many letters as the writer’s name');
  const edit = (...rows: number[][]) => changed((f) => {
    const t = all(f, 'trak')[0];
    t.kids = t.kids.filter((k) => k.type !== 'edts');
    t.kids.splice(1, 0, { type: 'edts', lead: new Uint8Array(0), kids: [{ type: 'elst', lead: new Uint8Array([...zeros(4), ...u32(rows.length), ...rows.flat().flatMap(u32)]), kids: [] }] });
  });
  checkWhole(edit([5000, 0xffffffff, 0x10000], [100_000, 0, 0x10000]));
  checkWhole(edit([100_000, 700, 0x10000]));
  refused(edit([5000, 7, 0x10000], [100_000, 0, 0x10000]), 'an edit of two that isn’t a wait');
  refused(edit([5000, 0xffffffff, 0x10000], [100_000, 0, 0x10000], [1, 0, 0x10000]), 'an edit of three');
});

test('nothing rides along with the frames', () => {
  const inside = (extra: Uint8Array | number[], first = false) => changed((f) => { const m = f.at(-1)!; m.lead = first ? cat(extra, m.lead) : cat(m.lead, extra); });
  refused(inside(phone), 'a phone’s file after the last frame');
  refused(inside(phone, true), 'and before the first');
  refused(inside([0]), 'one byte');
  // A frame said to be longer than it is, to take the extra in: the next one is no longer where it should be.
  refused(changed((f) => {
    const sizes = all(f, 'stsz')[0].lead;
    const view = new DataView(sizes.buffer);
    view.setUint32(12, view.getUint32(12) + phone.length);
    f.at(-1)!.lead = cat(f.at(-1)!.lead, phone);
  }), 'inside a frame that has been stretched');
});

// ---- files the page could make on a phone ----
// The two fixtures came from one laptop. These are written by the same writer, from made-up frames,
// with what a phone's encoder or its own recording may ask of it. Every one has to pass.

const frames = (times: number[], secs: number | number[], type: (i: number) => 'key' | 'delta' = (i) => (i ? 'delta' : 'key')) =>
  times.map((t, i) => new EncodedPacket(new Uint8Array(20 + ((i * 7) % 13)).fill(i), type(i), t, typeof secs === 'number' ? secs : secs[i]));
const SPS = [0x67, 0x64, 0, 31, 0xac, 0xd9, 0x40, 0x50, 5, 0xbb];
const PPS = [0x68, 0xeb, 0xe3, 0xcb];
const settings = (...tail: number[]) => new Uint8Array([1, 100, 0, 31, 255, 225, 0, SPS.length, ...SPS, 1, 0, PPS.length, ...PPS, ...tail]);
interface Made { video: EncodedPacket[]; avc?: Uint8Array | null; sound?: EncodedPacket[]; aac?: number[]; soundFirst?: boolean; matrix?: number[]; more?: Record<string, unknown>; frameRate?: number }
async function made({ video, avc = settings(253, 248, 248, 0), sound, aac = [0x11, 0x90], soundFirst, matrix, more, frameRate }: Made) {
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const pictures = new EncodedVideoPacketSource('avc');
  const voice = new EncodedAudioPacketSource('aac');
  const addSound = () => sound && output.addAudioTrack(voice, { languageCode: 'eng', bitrate: 128_000 });
  if (soundFirst) addSound();
  output.addVideoTrack(pictures, { ...(matrix ? { transformationMatrix: matrix as never } : {}), ...(frameRate ? { frameRate } : {}) });
  if (!soundFirst) addSound();
  await output.start();
  const decoderConfig = { codec: 'avc1.64001f', codedWidth: 1280, codedHeight: 720, ...(avc ? { description: avc } : {}), ...more };
  const sending = [
    (async () => { for (const p of video) await pictures.add(p, { decoderConfig }); pictures.close(); })(),
    (async () => {
      for (const p of sound ?? []) await voice.add(p, { decoderConfig: { codec: 'mp4a.40.2', sampleRate: 48_000, numberOfChannels: 2, description: new Uint8Array(aac) } });
      if (sound) voice.close();
    })(),
  ];
  await Promise.all(sending);
  await output.finalize();
  return new Uint8Array(output.target.buffer!);
}
const has = (b: Uint8Array, type: string) => Buffer.from(b).includes(type, 0, 'latin1');
const steady = (n: number, rate = 30) => Array.from({ length: n }, (_, i) => i / rate);
const voice = (n: number, from = 0) => frames(steady(n, 48_000 / 1024).map((t) => t + from), 1024 / 48_000, () => 'key');

test('a phone’s frames come at uneven times, and its key frames where it likes', async () => {
  let t = 0;
  const steps = Array.from({ length: 900 }, (_, i) => [0.033, 0.0335, 0.0166, 0.05, 0.0333][(i * i) % 5]);
  const times = steps.map((s) => { const at = t; t += s; return at; });
  const file = await made({ video: frames(times, steps, (i) => (i % 47 ? 'delta' : 'key')), sound: voice(1400) });
  assert.ok(new DataView(all(parse(file), 'stts')[0].lead.buffer).getUint32(4) > 100);
  assert.deepEqual([checkWhole(file).sound, checkWhole(file).w], [true, 1280]);
  checkWhole(await made({ video: frames(steady(5), 1 / 30, () => 'key') }));
  checkWhole(await made({ video: frames([0], 0.5) }));
  checkWhole(await made({ video: frames([0, 20], [20, 12]) })); // a still scene
  checkWhole(await made({ video: frames(steady(60), 1 / 30), frameRate: 30 }));
});

test('frames kept out of order pass, whichever way the encoder does it', async () => {
  const order = [0, 3, 1, 2, 6, 4, 5, 9, 7, 8];
  const file = await made({ video: frames(order.map((n) => n / 30), 1 / 30) });
  assert.ok(has(file, 'ctts') && has(file, 'cslg'));
  assert.equal(checkWhole(file).total, file.length);
  // Several groups, each beginning again, and a start that isn't nought.
  const groups = [0, 10, 20].flatMap((g) => order.map((n) => (n + g) / 30 + 0.25));
  checkWhole(await made({ video: frames(groups, 1 / 30, (i) => (i % 10 ? 'delta' : 'key')), sound: voice(60) }));
  const hidden = changed((f) => { all(f, 'cslg')[0].lead.set(words(20), 4); }, file);
  refused(hidden, 'words in cslg');
  refused(changed((f) => { all(f, 'cslg')[0].lead[7] ^= 1; }, file), 'cslg that doesn’t match');
  refused(changed((f) => { const c = all(f, 'ctts')[0].lead; c.set(words(4), c.length - 4); }, file), 'words in ctts');
});

test('sound or pictures that start late or early pass', async () => {
  const video = frames(steady(60), 1 / 30);
  const late = await made({ video, sound: voice(90, 0.021) });
  assert.ok(has(late, 'elst'));
  checkWhole(late);
  const early = await made({ video, sound: voice(90, -0.044) }); // the run-in an iPhone's own sound has
  assert.ok(has(early, 'elst'));
  checkWhole(early);
  checkWhole(await made({ video: frames(steady(60).map((t) => t + 0.3), 1 / 30), sound: voice(90) }));
});

test('a sound track of one packet, of none, or that comes first passes', async () => {
  const video = frames(steady(10), 1 / 30);
  for (const n of [1, 2, 3]) assert.equal(checkWhole(await made({ video, sound: voice(n) })).sound, true, `${n}`);
  assert.equal(checkWhole(await made({ video, sound: voice(20), soundFirst: true })).sound, true);
  for (const soundFirst of [true, false]) assert.equal(checkWhole(await made({ video, sound: [], soundFirst })).sound, false);
});

test('any settings an encoder may give pass', async () => {
  const video = frames(steady(10), 1 / 30);
  checkWhole(await made({ video, avc: settings() })); // some leave off the last four bytes
  const sound = voice(10);
  checkWhole(await made({ video, sound, aac: [0x11, 0x90, 0x56, 0xe5, 0] })); // as an iPhone writes them
  checkWhole(await made({ video, sound, aac: [0x13, 0x10, 0x56, 0xe5, 0x9d, 0x48, 0x80] }));
  // No settings apart from the frames: the writer finds them in the first one.
  const loose = video.map((p, i) => new EncodedPacket(new Uint8Array(i ? [0, 0, 0, 1, 0x41, 9, 9] : [0, 0, 0, 1, ...SPS, 0, 0, 0, 1, ...PPS, 0, 0, 0, 1, 0x65, 9, 9]), p.type, p.timestamp, p.duration));
  checkWhole(await made({ video: loose, avc: null }));
  checkWhole(await made({ video, more: { colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: true } } }));
  checkWhole(await made({ video, more: { displayAspectWidth: 1281, displayAspectHeight: 720 } }));
});

test('a phone’s own way up, passed on, passes', async () => {
  const video = frames(steady(10), 1 / 30);
  for (const matrix of [[1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0, -1, 0, 0, 1080, 0, 1], [-1, 0, 0, 0, -1, 0, 3840, 2160, 1]]) checkWhole(await made({ video, matrix }));
});
