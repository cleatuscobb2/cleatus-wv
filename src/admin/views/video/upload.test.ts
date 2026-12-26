import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WAITS, checkPrepared, sendVideo, steady } from './upload.ts';
import { PART_BYTES } from '../../video-rules.ts';
import type { PreparedVideo } from './prepare.ts';

/* A file laid out as Mediabunny lays one out, with just enough in it for the server's check. */
const text = (s: string) => [...s].map((c) => c.charCodeAt(0));
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const box = (type: string, ...inside: number[][]) => { const b = inside.flat(); return [...u32(b.length + 8), ...text(type), ...b]; };
const zeros = (n: number) => new Array<number>(n).fill(0);
const track = (id: number, kind: 'vide' | 'soun', w: number, h: number, secs: number) => box('trak',
  box('tkhd', [0, 0, 0, 3], zeros(8), u32(id), zeros(4), u32(secs * 1000), zeros(8), zeros(8), zeros(36), u32(w * 65536), u32(h * 65536)),
  box('mdia', box('mdhd', zeros(4), zeros(8), u32(1000), u32(secs * 1000), zeros(4)), box('hdlr', zeros(8), text(kind), zeros(12), [0])));
function film(size: number, { sound = false, secs = 12, extra = [] as number[] } = {}): Uint8Array {
  const head = [
    ...box('ftyp', text('isom'), u32(512), text('isom')),
    ...box('moov', box('mvhd', zeros(12), u32(1000), u32(secs * 1000), zeros(80)), track(1, 'vide', 1280, 720, secs), sound ? track(2, 'soun', 0, 0, secs) : [], extra),
  ];
  const out = new Uint8Array(size);
  out.set(head);
  out.set([...u32(size - head.length), ...text('mdat')], head.length);
  out.fill(7, head.length + 8);
  return out;
}
const video = (over: Partial<PreparedVideo> = {}): PreparedVideo => ({
  poster: new Blob(['still'], { type: 'image/jpeg' }), clip: film(5000), full: film(PART_BYTES * 2 + 1000, { sound: true }),
  w: 1280, h: 720, secs: 12, sound: true, soundLost: false, ...over,
});

const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** A site that takes everything, and remembers what it was sent. */
function site(trouble: (url: string, nth: number) => Response | Error | null = () => null) {
  const seen: { url: string; bytes: Uint8Array; headers: unknown }[] = [];
  let nth = 0;
  const send = async (url: string, init?: RequestInit) => {
    const no = trouble(url, ++nth);
    if (no instanceof Error) throw no;
    if (no) return no;
    seen.push({ url, headers: init?.headers, bytes: new Uint8Array(await new Response(init?.body).arrayBuffer()) });
    const n = seen.length;
    if (url === '/api/admin/photo') return answer({ token: 'still', width: 1280, height: 720, bytes: 5 });
    return answer({
      token: `t${n}`, bytes: 1, receipt: `r${n}`,
      ...(url.endsWith('first') ? { total: 1, w: 1280, h: 720, secs: 12, sound: true } : {}),
    });
  };
  return { seen, send };
}
const noWait = async () => {};

test('a video goes up as its still, its clip and its parts, in order, and comes back as receipts', async () => {
  const v = video();
  const { seen, send } = site();
  const said: string[] = [];
  const out = await sendVideo(v, (n, of) => said.push(`${n} of ${of}`), send, noWait);
  assert.deepEqual(seen.map((s) => s.url), [
    '/api/admin/photo', '/api/admin/video?kind=clip', '/api/admin/video?kind=first', '/api/admin/video?kind=rest', '/api/admin/video?kind=rest',
  ]);
  assert.deepEqual(said, ['1 of 5', '2 of 5', '3 of 5', '4 of 5', '5 of 5']);
  assert.deepEqual(seen.slice(2).map((s) => s.bytes.length), [PART_BYTES, PART_BYTES, 1000]);
  assert.ok(Buffer.concat(seen.slice(2).map((s) => s.bytes)).equals(Buffer.from(v.full)));
  assert.deepEqual(seen[1].bytes, v.clip);
  assert.equal((seen[1].headers as Record<string, string>)['x-cleatus-admin'], '1');
  assert.deepEqual(out, { token: 'still', w: 1280, h: 720, secs: 12, sound: true, sent: { clip: 'r2', parts: ['r3', 'r4', 'r5'] } });
});

test('a file that does not arrive is tried again up to three times, after a wait', async () => {
  const waits: number[] = [];
  const lost = new TypeError('Failed to fetch');
  // The third request and the two tries after it are lost; the next gets through.
  const { seen, send } = site((_url, nth) => (nth >= 3 && nth <= 5 ? lost : null));
  const out = await sendVideo(video(), undefined, send, async (ms) => { waits.push(ms); });
  assert.deepEqual(waits, WAITS);
  assert.equal(seen.length, 5);
  assert.equal(out.sent.parts.length, 3);

  let tries = 0;
  const gone = site((url) => (url.endsWith('rest') ? (tries++, lost) : null));
  await assert.rejects(sendVideo(video(), undefined, gone.send, noWait), { message: 'couldn\'t reach the site (check the connection)' });
  assert.equal(tries, 4);
  assert.equal(gone.seen.length, 3); // the still, the clip and the first part; nothing after the one that failed
});

test('a refusal is not tried again: its words are shown and nothing more is sent', async () => {
  let tries = 0;
  const { seen, send } = site((url) => (url.endsWith('clip') ? (tries++, answer({ error: 'this clip has sound in it' }, 400)) : null));
  await assert.rejects(sendVideo(video(), undefined, send, noWait), { message: 'this clip has sound in it' });
  assert.equal(tries, 1);
  assert.deepEqual(seen.map((s) => s.url), ['/api/admin/photo']);
});

test('a busy site is tried again; its last answer stands', async () => {
  let n = 0;
  const res = await steady(async () => answer({}, ++n < 3 ? 503 : 200), noWait)('/x');
  assert.equal(res.status, 200);
  assert.equal(n, 3);
  n = 0;
  assert.equal((await steady(async () => { n++; return answer({}, 502); }, noWait)('/x')).status, 502);
  assert.equal(n, 4);
});

test('an answer with no receipt in it is a failure, never a video that went up', async () => {
  const { send } = site((url) => (url.endsWith('clip') ? new Response('<html>') : null));
  await assert.rejects(sendVideo(video(), undefined, send, noWait), /cut off/);
});

test('what the server would refuse is refused before anything is sent', async () => {
  checkPrepared(video());
  const bad: Partial<PreparedVideo>[] = [
    { clip: film(5000, { sound: true }) }, // a clip with sound
    { clip: film(1_000_001) }, // a clip too big
    { full: film(9000, { secs: 70 }) }, // too long
    { full: film(9000, { extra: box('udta', zeros(8)) }) }, // where a phone keeps the place
    { full: film(9000).subarray(0, 8000) }, // cut short
  ];
  for (const over of bad) {
    const { seen, send } = site();
    await assert.rejects(sendVideo(video(over), undefined, send, noWait), Error);
    assert.equal(seen.length, 0);
  }
});
