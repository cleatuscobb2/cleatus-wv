import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Mp4Error, checkFirst, checkWhole } from './mp4.ts';

const file = (name: string) => new Uint8Array(readFileSync(new URL(`./fixtures/video/${name}`, import.meta.url)));
const full = file('full.mp4');
const clip = file('clip.mp4');
const phone = file('phone-original.mp4');

const cat = (...parts: (Uint8Array | number[])[]) => new Uint8Array(parts.flatMap((p) => [...p]));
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
const ftyp = box('ftyp', ascii('isom'), u32(512), ascii('isom'));
const mvhd = box('mvhd', zeros(12), u32(1000), u32(2500), zeros(80));
const mvhd1 = box('mvhd', [1, 0, 0, 0], zeros(16), u32(1000), u32(0), u32(2500), zeros(80));
const tkhd = (w: number, h: number) => box('tkhd', zeros(76), u32(w * 65536), u32(h * 65536));
const hdlr = (kind: string, name = 'x') => box('hdlr', zeros(8), ascii(kind), zeros(12), ascii(name), [0]);
const stbl = (...more: Uint8Array[]) => box('stbl', box('stco', zeros(4), u32(1), u32(0)), ...more);
const trak = (kind = 'vide', { extra = [], deep = [] }: { extra?: Uint8Array[]; deep?: Uint8Array[] } = {}) =>
  box('trak', kind === 'vide' ? tkhd(320, 180) : tkhd(0, 0), box('mdia', hdlr(kind), box('minf', stbl(...deep))), ...extra);
const mdat = box('mdat', [1, 2, 3, 4]);
const movie = (...moov: Uint8Array[]) => cat(ftyp, box('moov', ...moov), mdat);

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
  assert.deepEqual(checkWhole(movie(mvhd, trak())), { ...want, total: movie(mvhd, trak()).length });
  assert.deepEqual(checkWhole(movie(mvhd, trak(), trak('soun'))).sound, true);
  assert.equal(checkWhole(movie(mvhd1, trak())).secs, 2.5);
  const long = cat(ftyp, longBox('moov', mvhd, trak()), longBox('mdat', [1, 2, 3]));
  assert.deepEqual(checkWhole(long), { ...want, total: long.length });
});

test('hidden data inside the headers is refused at any depth', () => {
  for (const type of ['udta', 'meta', 'uuid', 'free', 'skip', 'loci', '\u00a9xyz', 'mvex', 'iods', 'constructor', '__proto__'.slice(0, 4)]) {
    const extra = box(type, ascii('+21.0285+105.8542/'));
    refused(movie(mvhd, trak(), extra), `${type} in moov`);
    refused(movie(mvhd, trak('vide', { extra: [extra] })), `${type} in trak`);
    refused(movie(mvhd, trak('vide', { deep: [extra] })), `${type} in stbl`);
  }
});

test('hidden data tucked into a listed box is refused', () => {
  const place = ascii('+21.0285+105.8542/');
  refused(movie(box('mvhd', mvhd.subarray(8), place), trak()), 'a long mvhd');
  refused(movie(mvhd, trak('vide', { deep: [box('stts', zeros(8), place)] })), 'a long table');
  refused(movie(mvhd, trak('vide', { deep: [box('stsd', zeros(4), u32(1), box('mebx', place))] })), 'another kind of track');
  refused(movie(mvhd, trak('vide', { deep: [box('stsd', zeros(4), u32(1), box('avc1', zeros(78), box('uuid', place)))] })), 'beside the picture settings');
  refused(movie(mvhd, mvhd, trak()), 'two of a kind');
  refused(movie(mvhd, box('trak', tkhd(320, 180), box('mdia', hdlr('vide', 'x'.repeat(200))))), 'a long name');
  refused(movie(mvhd, trak(), trak('meta')), 'a track that is neither pictures nor sound');
});

test('the file is ftyp, moov, mdat, in that order, with nothing before, between or after', () => {
  const moov = box('moov', mvhd, trak());
  refused(cat(ftyp, moov, mdat, box('free')), 'after');
  refused(cat(ftyp, moov, mdat, [0]), 'one byte after');
  refused(cat(ftyp, mdat, moov), 'moov last');
  refused(cat(ftyp, box('free'), moov, mdat), 'between');
  refused(cat(ftyp, moov, box('uuid', zeros(16)), mdat), 'before mdat');
  refused(cat(moov, mdat), 'no ftyp');
  refused(cat(ftyp, moov), 'no mdat');
  refused(cat(ftyp, moov, box('mdat')), 'an empty mdat');
});

test('an mdat that claims more than the file has is only right for a first part', () => {
  const short = cat(ftyp, box('moov', mvhd, trak()), u32(5000), ascii('mdat'), [1, 2, 3]);
  assert.throws(() => checkWhole(short), Mp4Error);
  assert.equal(checkFirst(short).total, short.length - 11 + 5000);
});

test('tracks: one of pictures, at most one of sound', () => {
  refused(movie(mvhd), 'no tracks');
  refused(movie(mvhd, trak('soun')), 'only sound');
  refused(movie(mvhd, trak(), trak('soun'), trak('soun')), 'two of sound');
  refused(movie(mvhd, trak(), trak()), 'two of pictures');
  assert.equal(checkWhole(movie(mvhd, trak(), trak('soun'))).sound, true);
});

test('lengths that lie are refused, and nothing is read outside the file', () => {
  const moov = box('moov', mvhd, trak());
  for (const size of [0, 1, 2, 7, 0xffffffff]) {
    refused(cat(ftyp, u32(size), moov.subarray(4), mdat), `moov says ${size}`);
    refused(cat(u32(size), ftyp.subarray(4), moov, mdat), `ftyp says ${size}`);
    refused(movie(mvhd, trak(), cat(u32(size), ascii('trak'))), `a trak says ${size}`);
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
  for (const bad of [phone, new Uint8Array(0), movie(mvhd), movie(mvhd, trak(), box('udta'))]) {
    try { checkWhole(bad); assert.fail('passed'); } catch (e) {
      assert.ok(e instanceof Mp4Error);
      assert.doesNotMatch(e.message, /box|moov|mdat|ftyp|udta|trak|atom/i);
    }
  }
});
