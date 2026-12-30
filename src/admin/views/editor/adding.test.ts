/** Run with: npm test — the queue of photos and videos on their way in (adding.ts), with the browser's part played here. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAdding, type AddingOptions, type Steps } from './adding.ts';
import type { PreparedVideo } from '../video/prepare.ts';
import type { UploadRow } from './photos.ts';

(globalThis as { document?: unknown }).document ??= { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} };

class VideoError extends Error {}
class VideoRefused extends Error {}
const photo = (name: string, at: number) => new File(['x'], name, { type: 'image/jpeg', lastModified: at });
const video = (name: string, at: number) => new File(['x'], name, { type: 'video/mp4', lastModified: at });
/** Long enough for everything that isn't waiting on a test to have happened. */
const settle = () => new Promise((ok) => setTimeout(ok, 5));

/** An editor with a queue. Each video stops at "prepare" and at "send" until the test lets it go on. */
function editor(room?: AddingOptions['room']) {
  const log: string[] = [];
  const rows = new Map<number, UploadRow>();
  const said: string[] = [];
  let id = 0;
  let removed = 0;
  const held: { what: string; go(): void; fail(e: Error): void }[] = [];
  const hold = (what: string, signal?: AbortSignal) => new Promise<void>((go, fail) => {
    log.push(what);
    held.push({ what, go, fail });
    signal?.addEventListener('abort', () => fail(signal.reason as Error));
  });
  const steps: Steps = {
    prepare: async (file) => { log.push(`shrink ${file.name}`); return file; },
    readExif: async () => ({ taken: null }),
    sendPhoto: async () => ({ token: 't', width: 1, height: 1, bytes: 1 }),
    video: async () => [
      {
        VideoError: VideoError as never,
        prepareVideo: async (file: File, _on: unknown, signal: AbortSignal) => {
          await hold(`prepare ${file.name}`, signal);
          return { poster: file, soundLost: false } as unknown as PreparedVideo;
        },
      } as never,
      {
        VideoRefused: VideoRefused as never,
        sendVideo: async (v: PreparedVideo, _on: unknown, { signal }: { signal: AbortSignal }) => {
          await hold(`send ${(v.poster as File).name}`, signal);
          return { token: 't' };
        },
      } as never,
    ],
  };
  const options: AddingOptions = {
    uploads: {
      get rows() { return [...rows.values()]; },
      add: (name, state = '') => { rows.set(++id, { id, name, state }); return id; },
      set: (n, patch) => { const row = rows.get(n); if (row) rows.set(n, { ...row, ...patch }); },
      remove: (n) => { rows.delete(n); },
    },
    photo: ({ file }) => { log.push(`in ${file.name}`); return { state: 'added' }; },
    video: ({ file }) => { log.push(`in ${file.name}`); return { state: 'added' }; },
    room, say: (note) => { said.push(note); }, changed() {}, removed: () => { removed++; },
  };
  const adding = createAdding(() => options, steps);
  return {
    adding, log, said,
    states: () => [...rows.values()].map((r) => `${r.name}: ${r.state}`),
    counts: () => [adding.uploading(), adding.videos(), adding.waiting(), adding.unfinished()],
    removed: () => removed,
    /** Lets the oldest held step go on, or fail. */
    async next(what: string, error?: Error) {
      const at = held.findIndex((h) => h.what === what);
      assert.ok(at >= 0, `${what} is not waiting: ${held.map((h) => h.what).join(', ')}`);
      const [step] = held.splice(at, 1);
      if (error) step.fail(error); else step.go();
      await settle();
    },
    press(name: string, label: string) {
      const button = [...rows.values()].find((r) => r.name === name)?.buttons?.find((b) => b.label === label);
      assert.ok(button, `${name} has no "${label}"`);
      button.press();
    },
    buttons: (name: string) => ([...rows.values()].find((r) => r.name === name)?.buttons ?? []).map((b) => b.label),
  };
}

test('files go in one after another, in the order they were taken', async () => {
  const e = editor();
  void e.adding.add([video('b.mp4', 2), photo('c.jpg', 3), photo('a.jpg', 1)]);
  await settle();
  assert.deepEqual(e.states(), ['a.jpg: added', 'b.mp4: preparing video…', 'c.jpg: waiting…']);
  assert.deepEqual(e.counts(), [2, 1, 0, true]);
  await e.next('prepare b.mp4');
  await e.next('send b.mp4');
  assert.deepEqual(e.log, ['shrink a.jpg', 'in a.jpg', 'prepare b.mp4', 'send b.mp4', 'in b.mp4', 'shrink c.jpg', 'in c.jpg']);
  assert.deepEqual(e.counts(), [0, 0, 0, false]);
});

test('one video is prepared at a time, even when more are chosen meanwhile', async () => {
  const e = editor();
  void e.adding.add([video('a.mp4', 1)]);
  await settle();
  void e.adding.add([video('b.mp4', 1)]);
  await settle();
  assert.deepEqual(e.log, ['prepare a.mp4']);
  assert.deepEqual(e.counts(), [2, 2, 0, true]);
  await e.next('prepare a.mp4');
  assert.deepEqual(e.log, ['prepare a.mp4', 'send a.mp4']);
  await e.next('send a.mp4');
  assert.deepEqual(e.log.slice(2), ['in a.mp4', 'prepare b.mp4']);
});

test('Remove takes a file out at any point, and the next one goes on', async () => {
  const e = editor();
  void e.adding.add([video('a.mp4', 1), video('b.mp4', 2), video('c.mp4', 3)]);
  await settle();
  e.press('b.mp4', 'Remove'); // still waiting its turn
  assert.deepEqual(e.counts(), [2, 2, 0, true]);
  e.press('a.mp4', 'Remove'); // being prepared
  await settle();
  assert.deepEqual(e.states(), ['c.mp4: preparing video…']);
  await e.next('prepare c.mp4');
  e.press('c.mp4', 'Remove'); // being sent
  await settle();
  assert.deepEqual(e.states(), []);
  assert.deepEqual(e.counts(), [0, 0, 0, false]);
  assert.equal(e.removed(), 3);
  assert.ok(!e.log.some((line) => line.startsWith('in ') || line === 'prepare b.mp4'));
});

test('a prepared video whose upload fails is kept, and "Try again" sends it without preparing it again', async () => {
  const e = editor();
  void e.adding.add([video('a.mp4', 1), photo('b.jpg', 2)]);
  await settle();
  await e.next('prepare a.mp4');
  await e.next('send a.mp4', new Error('The connection dropped.'));
  assert.deepEqual(e.states(), ['a.mp4: The connection dropped.', 'b.jpg: added']);
  assert.deepEqual(e.buttons('a.mp4'), ['Try again', 'Remove']);
  assert.deepEqual(e.counts(), [0, 0, 1, true]);
  e.press('a.mp4', 'Try again');
  await settle();
  assert.deepEqual(e.counts(), [1, 1, 0, true]);
  await e.next('send a.mp4');
  assert.deepEqual(e.states()[0], 'a.mp4: added');
  assert.equal(e.log.filter((line) => line === 'prepare a.mp4').length, 1);
  assert.deepEqual(e.counts(), [0, 0, 0, false]);
});

test('a video that can’t be made, or that the site refuses for good, offers only Remove', async () => {
  const e = editor();
  void e.adding.add([video('a.mp4', 1), video('b.mp4', 2)]);
  await settle();
  await e.next('prepare a.mp4', new VideoError('It is over a minute long.'));
  await e.next('prepare b.mp4');
  await e.next('send b.mp4', new VideoRefused('It is too large.'));
  assert.deepEqual(e.states(), ['a.mp4: It is over a minute long.', 'b.mp4: It is too large.']);
  assert.deepEqual([e.buttons('a.mp4'), e.buttons('b.mp4')], [['Remove'], ['Remove']]);
  assert.deepEqual(e.counts(), [0, 0, 0, false]);
});

test('only as many as there is room for are taken', async () => {
  const e = editor((more, onTheirWay) => ({ take: Math.max(0, Math.min(more, 1 - onTheirWay)), note: 'Only one more fits.' }));
  void e.adding.add([photo('a.jpg', 1), photo('b.jpg', 2)]);
  await settle();
  assert.deepEqual(e.states(), ['a.jpg: added']);
  assert.deepEqual(e.said, ['Only one more fits.']);
});
