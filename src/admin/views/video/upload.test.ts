import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { BufferTarget, EncodedAudioPacketSource, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output } from 'mediabunny';
import { VideoRefused, WAITS, checkPrepared, sendVideo, steady } from './upload.ts';
import { PART_BYTES } from '../../video-rules.ts';
import type { PreparedVideo } from './prepare.ts';

/** A real file of `size` bytes, as the page's own writer makes one: one frame, with sound or without. */
async function film(size: number, { sound = false, secs = 12 } = {}): Promise<Uint8Array> {
  const write = async (frame: number) => {
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const pictures = new EncodedVideoPacketSource('avc');
    const voice = new EncodedAudioPacketSource('aac');
    output.addVideoTrack(pictures);
    if (sound) output.addAudioTrack(voice);
    await output.start();
    const avc = new Uint8Array([1, 66, 0, 30, 255, 225, 0, 4, 0x67, 66, 0, 30, 1, 0, 2, 0x68, 1]);
    const first = pictures.add(new EncodedPacket(new Uint8Array(frame).fill(7), 'key', 0, secs), {
      decoderConfig: { codec: 'avc1.42001e', codedWidth: 1280, codedHeight: 720, description: avc },
    });
    if (sound) {
      await voice.add(new EncodedPacket(new Uint8Array(9), 'key', 0, 0.02), {
        decoderConfig: { codec: 'mp4a.40.2', sampleRate: 48_000, numberOfChannels: 2, description: new Uint8Array([0x11, 0x90]) },
      });
    }
    await first;
    await output.finalize();
    return new Uint8Array(output.target.buffer!);
  };
  return write(size - (await write(1)).length + 1);
}
const video = async (over: Partial<PreparedVideo> = {}): Promise<PreparedVideo> => ({
  poster: new Blob(['still'], { type: 'image/jpeg' }), clip: await film(5000), full: await film(PART_BYTES * 2 + 1000, { sound: true }),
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
  const v = await video();
  const { seen, send } = site();
  const said: string[] = [];
  const out = await sendVideo(v, (n, of) => said.push(`${n} of ${of}`), { send, wait: noWait });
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

test('a file that does not arrive is tried again, long enough for Wi-Fi to come back', async () => {
  assert.ok(WAITS.reduce((a, b) => a + b) >= 50_000);
  const waits: number[] = [];
  const lost = new TypeError('Failed to fetch');
  // The third request and every try after it but the last are lost.
  const { seen, send } = site((_url, nth) => (nth >= 3 && nth < 3 + WAITS.length ? lost : null));
  const out = await sendVideo(await video(), undefined, { send, wait: async (ms) => { waits.push(ms); } });
  assert.deepEqual(waits, WAITS);
  assert.equal(seen.length, 5);
  assert.equal(out.sent.parts.length, 3);

  let tries = 0;
  const gone = site((url) => (url.endsWith('rest') ? (tries++, lost) : null));
  await assert.rejects(sendVideo(await video(), undefined, { send: gone.send, wait: noWait }), { message: 'couldn\'t reach the site (check the connection)' });
  assert.equal(tries, WAITS.length + 1);
  assert.equal(gone.seen.length, 3); // the still, the clip and the first part; nothing after the one that failed
});

/** A request nobody answers: it ends only when it is dropped. */
const stalled = (init?: RequestInit) => new Promise<Response>((_, no) => {
  init!.signal!.addEventListener('abort', () => no(init!.signal!.reason), { once: true });
});

test('a request that stalls is dropped and tried again, and after a few of those the site counts as out of reach', async () => {
  let n = 0;
  const once = steady({ send: async (_u, init) => (++n === 1 ? stalled(init) : answer({ ok: 1 })), wait: noWait, limit: 5 });
  assert.equal((await once('/x')).status, 200);
  assert.equal(n, 2);
  n = 0;
  const { send } = site();
  await assert.rejects(
    sendVideo(await video(), undefined, { send: async (u, init) => (u.endsWith('clip') ? (n++, stalled(init)) : send(u, init)), wait: noWait, limit: 20 }),
    { message: 'couldn\'t reach the site (check the connection)' },
  );
  assert.equal(n, 3);
});

test('stopping drops the request on its way, or the wait before the next, and sends nothing more', async () => {
  const stop = new AbortController();
  const { seen, send } = site();
  let dropped = false;
  const going = sendVideo(await video(), undefined, {
    signal: stop.signal, wait: noWait,
    send: async (u, init) => {
      if (!u.endsWith('first')) return send(u, init);
      setTimeout(() => stop.abort(), 1);
      return stalled(init).catch((e) => { dropped = true; throw e; });
    },
  });
  await assert.rejects(going);
  assert.equal(dropped, true);
  assert.equal(seen.length, 2);

  const later = new AbortController();
  let tries = 0;
  const waiting = steady({ signal: later.signal, send: async () => { tries++; setTimeout(() => later.abort(), 1); throw new TypeError('lost'); } })('/x');
  await assert.rejects(waiting, { name: 'AbortError' });
  assert.equal(tries, 1);
});

test('a refusal is not tried again: its words are shown and nothing more is sent', async () => {
  let tries = 0;
  const { seen, send } = site((url) => (url.endsWith('clip') ? (tries++, answer({ error: 'this clip has sound in it' }, 400)) : null));
  await assert.rejects(sendVideo(await video(), undefined, { send, wait: noWait }), (e) => e instanceof VideoRefused && e.message === 'this clip has sound in it');
  assert.equal(tries, 1);
  assert.deepEqual(seen.map((s) => s.url), ['/api/admin/photo']);
});

test('a busy site is tried again; its last answer stands', async () => {
  let n = 0;
  const res = await steady({ send: async () => answer({}, ++n < 3 ? 503 : 200), wait: noWait })('/x');
  assert.equal(res.status, 200);
  assert.equal(n, 3);
  n = 0;
  assert.equal((await steady({ send: async () => { n++; return answer({}, 502); }, wait: noWait })('/x')).status, 502);
  assert.equal(n, WAITS.length + 1);
});

test('a good answer that was cut off is asked for again, and is never taken for a video that went up', async () => {
  let cut = 0;
  const { seen, send } = site((url) => (url.endsWith('clip') && ++cut === 1 ? new Response('{"token":"t') : null));
  assert.equal((await sendVideo(await video(), undefined, { send, wait: noWait })).sent.parts.length, 3);
  assert.equal(seen.length, 5);
  const never = site((url) => (url.endsWith('clip') ? new Response('<html>') : null));
  await assert.rejects(sendVideo(await video(), undefined, { send: never.send, wait: noWait }), { message: 'the site didn’t take it — press Try again' });
});

test('a refusal with no words of its own is put plainly, and can be tried again', async () => {
  for (const [status, words] of [
    [404, 'you’ve been signed out: sign in again in another tab, then press Try again'], [413, 'the site didn’t take it — press Try again'],
    [502, 'the site didn’t take it — press Try again'],
  ] as const) {
    for (const at of ['photo', 'clip', 'rest']) {
      const { send } = site((url) => (url.endsWith(at) ? new Response('<html>', { status }) : null));
      await assert.rejects(sendVideo(await video(), undefined, { send, wait: noWait }), (e) => !(e instanceof VideoRefused) && (e as Error).message === words);
    }
  }
});

test('what the server would refuse is refused before anything is sent', async () => {
  checkPrepared(await video());
  const bad: Partial<PreparedVideo>[] = [
    { clip: await film(5000, { sound: true }) }, // a clip with sound
    { clip: await film(1_000_001) }, // a clip too big
    { full: await film(9000, { secs: 70 }) }, // too long
    { full: new Uint8Array(await readFile(new URL('../../fixtures/video/phone-original.mp4', import.meta.url))) }, // a phone's own file, with where it was filmed
    { full: (await film(9000)).subarray(0, 8000) }, // cut short
  ];
  for (const over of bad) {
    const { seen, send } = site();
    await assert.rejects(sendVideo(await video(over), undefined, { send, wait: noWait }), VideoRefused);
    assert.equal(seen.length, 0);
  }
});
