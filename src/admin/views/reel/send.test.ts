import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BufferTarget, EncodedPacket, EncodedVideoPacketSource, Mp4OutputFormat, Output } from 'mediabunny';
import { SHAPES, type Shape } from '../../reel.ts';
import { AdminError } from '../../ui/api.ts';
import { PART_BYTES } from '../../video-rules.ts';
import { VideoRefused } from '../video/upload.ts';
import type { MadeCut } from './make.ts';
import { Unanswered, ask, failureOf, nothingKept, publish, publishedNote, removedNote, type Along, type Doing } from './publish.ts';
import { filesOf, sendCut } from './send.ts';

/** A real silent file of about `size` bytes, laid out as the page's own writer makes one. */
async function cut(shape: Shape, size = 5000, { w, h } = SHAPES[shape]): Promise<MadeCut> {
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const pictures = new EncodedVideoPacketSource('avc');
  output.addVideoTrack(pictures);
  await output.start();
  await pictures.add(new EncodedPacket(new Uint8Array(size).fill(7), 'key', 0, 20), {
    decoderConfig: { codec: 'avc1.42001f', codedWidth: w, codedHeight: h, description: new Uint8Array([1, 66, 0, 31, 255, 225, 0, 4, 0x67, 66, 0, 31, 1, 0, 2, 0x68, 1]) },
  });
  await output.finalize();
  return { still: new Blob(['still'], { type: 'image/jpeg' }), full: new Uint8Array(output.target.buffer!), w, h, secs: 20 };
}
const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
/** A site that takes everything and numbers its receipts. */
function site(trouble: (url: string) => Response | null = () => null) {
  const seen: { url: string; bytes: number }[] = [];
  const send = async (url: string, init?: RequestInit) => {
    const no = trouble(url);
    if (no) return no;
    seen.push({ url, bytes: (await new Response(init?.body).arrayBuffer()).byteLength });
    return answer(url === '/api/admin/photo' ? { token: 'still', width: 1, height: 1, bytes: 5 } : { token: 't', bytes: 1, receipt: `r${seen.length}` });
  };
  return { seen, send };
}
const wait = async () => {};

test('a cut goes up as its still and its parts, in order, and comes back as receipts', async () => {
  const c = await cut('tall', PART_BYTES + 1000);
  const { seen, send } = site();
  const said: number[] = [];
  assert.deepEqual(await sendCut(c, 'tall', (n) => said.push(n), { send, wait }), { still: 'still', parts: ['r2', 'r3'] });
  assert.deepEqual(seen.map((s) => s.url), ['/api/admin/photo', '/api/admin/video?kind=first', '/api/admin/video?kind=rest']);
  assert.equal(seen[1].bytes + seen[2].bytes, c.full.length);
  assert.deepEqual(said, [1, 2, 3]);
  assert.equal(filesOf(c), 3);
});

test('a cut of the wrong shape, or cut short, is refused before anything is sent', async () => {
  const good = await cut('tall');
  for (const [c, shape] of [[good, 'wide'], [{ ...good, full: good.full.subarray(0, 4000) }, 'tall']] as const) {
    const { seen, send } = site();
    await assert.rejects(sendCut(c, shape, undefined, { send, wait }), VideoRefused);
    assert.equal(seen.length, 0);
  }
});

test('what the site says no to is said in its own words, or in plain ones', async () => {
  const c = await cut('wide');
  const no = site((u) => (u.includes('video') ? answer({ error: 'that video is too large' }, 400) : null));
  await assert.rejects(sendCut(c, 'wide', undefined, { send: no.send, wait }), (e) => e instanceof VideoRefused && e.message === 'that video is too large');
  const out = site((u) => (u.includes('video') ? new Response('Not found', { status: 404 }) : null));
  await assert.rejects(sendCut(c, 'wide', undefined, { send: out.send, wait }), (e) => !(e instanceof VideoRefused) && /signed out/.test((e as Error).message));
});

const WHAT = { trip: 't', version: 'v1', plan: { title: 'T', look: 'as-shot' as const, shots: [] } };
/** Steps that work, counted, and any of them made to fail. */
function steps(over: Partial<Doing> = {}) {
  const did: string[] = [];
  const along: string[] = [];
  const doing: Doing = {
    make: async (_plan, shape, onProgress) => { did.push(`make ${shape}`); onProgress(0.5); return cut(shape); },
    send: async (_cut, shape, onFile) => { did.push(`send ${shape}`); onFile(1); return { still: shape, parts: [shape] }; },
    save: async (body) => { did.push(`save ${body.version} ${body.tall.still} ${body.wide.still}`); return { commit: 'abc' }; },
    ...over,
  };
  return { did, along, doing, say: (a: Along) => { along.push(`${a.step} ${a.done}`); } };
}

test('a save makes tall, then wide, sends both and publishes once, saying how far along it is', async () => {
  const s = steps();
  const kept = nothingKept();
  assert.deepEqual(await publish(WHAT, kept, s.doing, s.say, new AbortController().signal), { commit: 'abc' });
  assert.deepEqual(s.did, ['make tall', 'make wide', 'send tall', 'send wide', 'save v1 tall wide']);
  assert.deepEqual(s.along, ['tall 0', 'tall 0.5', 'wide 0', 'wide 0.5', 'send 0', 'send 0.25', 'send 0.75', 'save 0']);
});

test('a failure to send keeps both cuts, and what is up already: trying again only sends the rest', async () => {
  const kept = nothingKept();
  const lost = steps({ send: async (_c, shape) => { if (shape === 'wide') throw new Error('couldn’t reach the site'); return { still: shape, parts: [] }; } });
  await assert.rejects(publish(WHAT, kept, lost.doing, lost.say, new AbortController().signal));
  assert.ok(kept.tall && kept.wide && kept.sent.tall && !kept.sent.wide);
  const again = steps();
  await publish(WHAT, kept, again.doing, again.say, new AbortController().signal);
  assert.deepEqual(again.did, ['send wide', 'save v1 tall wide']);
});

test('a cut the site will never take is made again; the other one is not', async () => {
  const kept = nothingKept();
  const no = steps({ send: async (_c, shape) => { if (shape === 'wide') throw new VideoRefused('no'); return { still: shape, parts: [] }; } });
  await assert.rejects(publish(WHAT, kept, no.doing, no.say, new AbortController().signal));
  const again = steps();
  await publish(WHAT, kept, again.doing, again.say, new AbortController().signal);
  assert.deepEqual(again.did, ['make wide', 'send wide', 'save v1 tall wide']);
});

test('receipts that have run out are asked for again, and a bad cut is made again; anything else only asks for the save again', async () => {
  for (const [error, did] of [
    [new AdminError(400, 'the phone cut was uploaded too long ago', { again: 'send' }), ['send tall', 'send wide', 'save v1 tall wide']],
    [new AdminError(400, 'the phone cut has sound', { again: 'make' }), ['make tall', 'make wide', 'send tall', 'send wide', 'save v1 tall wide']],
    [new AdminError(400, 'Shot 1 isn’t one of this trip’s photos'), ['save v1 tall wide']],
    [new AdminError(404, 'HTTP 404'), ['save v1 tall wide']],
    [new AdminError(409, 'conflict'), ['save v1 tall wide']],
    [new AdminError(429, 'too many saves'), ['save v1 tall wide']],
    [new AdminError(500, 'HTTP 500'), ['save v1 tall wide']],
    [new Unanswered(new TypeError('Failed to fetch')), ['save v1 tall wide']],
  ] as const) {
    const kept = nothingKept();
    const no = steps({ save: async () => { throw error; } });
    await assert.rejects(publish(WHAT, kept, no.doing, no.say, new AbortController().signal));
    const again = steps();
    await publish(WHAT, kept, again.doing, again.say, new AbortController().signal);
    assert.deepEqual(again.did, did);
  }
});

test('stopping part-way publishes nothing, and keeps the cut that was finished', async () => {
  const stop = new AbortController();
  const kept = nothingKept();
  const s = steps({ make: async (_plan, shape) => { if (shape === 'wide') stop.abort(); return cut(shape); } });
  await assert.rejects(publish(WHAT, kept, s.doing, s.say, stop.signal), { name: 'AbortError' });
  assert.ok(kept.tall && !kept.wide);
  assert.deepEqual(s.did, []);
});

test('why it stopped is put in words, and a conflict says what to do', () => {
  const said = (e: unknown, hosted = true) => failureOf(e, { hosted, plan: 'kept' });
  assert.match(said(new AdminError(409, 'conflict')).text, /^Nothing was published: the reel was changed somewhere else.*Reload/);
  assert.equal(said(new AdminError(409, 'conflict')).again, false);
  assert.doesNotMatch(failureOf(new AdminError(409, 'conflict'), { hosted: true, plan: 'lost' }).text, /Reload/);
  assert.match(said(new AdminError(404, 'HTTP 404')).text, /signed out/);
  assert.equal(said(new TypeError('Failed to fetch'), false).text, 'Nothing was saved: couldn\'t reach the site (check the connection).');
  assert.equal(said(new Error('This phone ran out of room.')).text, 'Nothing was published: This phone ran out of room.');
  // The same answer would come however often it was asked for.
  const hidden = said(new AdminError(400, 'Shot 1 isn’t one of this trip’s photos'));
  assert.deepEqual([hidden.again, hidden.reload], [false, true]);
  assert.match(hidden.text, /^Nothing was published: Shot 1 isn’t one of this trip’s photos\. Reload/);
  assert.equal(said(new AdminError(400, 'the phone cut was uploaded too long ago — send it again', { again: 'send' })).again, true);
});

test('when no answer comes, nothing is said that may not be true', () => {
  for (const removing of [false, true]) {
    const f = failureOf(new Unanswered(new TypeError('x')), { hosted: true, plan: 'kept', removing });
    assert.deepEqual([f.again, f.unsure], [true, true]);
    assert.match(f.text, /didn’t answer/);
    assert.doesNotMatch(f.text, /Nothing was|wasn’t removed/);
  }
  assert.match(failureOf(new AdminError(500, 'HTTP 500'), { hosted: true, plan: 'kept', removing: true }).text, /^It wasn’t removed: /);
  for (const hosted of [true, false]) for (const note of [publishedNote, removedNote]) assert.doesNotMatch(note(hosted, null), /null|undefined| as /);
});

test('the last request is asked again by itself until an answer comes, and a refusal is an answer', async () => {
  const body = { trip: 't', version: 'v1', remove: true as const };
  const answers = [() => { throw new TypeError('Failed to fetch'); }, () => new Response('busy', { status: 503 }), () => new Response('{"commit":"ab', { status: 200 }), () => answer({ commit: null, reel: null })];
  let asked = 0;
  assert.deepEqual(await ask(body, { wait, send: async () => answers[asked++]() }), { commit: null, reel: null });
  assert.equal(asked, 4);
  asked = 0;
  await assert.rejects(ask(body, { wait, send: async () => { asked++; return answer({ error: 'conflict' }, 409); } }), (e) => e instanceof AdminError && e.status === 409);
  assert.equal(asked, 1);
  await assert.rejects(ask(body, { wait, send: async () => { throw new TypeError('Failed to fetch'); } }), Unanswered);
});
