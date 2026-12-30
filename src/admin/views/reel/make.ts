/**
 * Makes one finished cut of a reel, here in the browser: every frame drawn by the same stage as the
 * preview, and encoded as the site keeps a video (H.264 in an MP4, no sound, nothing else in it).
 * Its first frame is also kept as a photograph, which holds the reel's place on the page.
 */
import { REEL_FPS, SHAPES, reelSecs, type ReelPlan, type Shape } from '../../reel.ts';
import { checkWhole } from '../../mp4.ts';
import { MAX_FULL_BYTES } from '../../video-rules.ts';
import { asPhoto, copierOf } from './copied.ts';
import { ReelError, inTime } from './errors.ts';
import { mediabunny } from './films.ts';
import { createStage } from './stage.ts';

export { ReelError } from './errors.ts';

export interface MadeCut {
  /** The first frame, a JPEG. */
  still: Blob;
  full: Uint8Array;
  w: number;
  h: number;
  secs: number;
}

/** About 4 MB for 20 seconds. The most a reel can last is 40, which is still well inside what the site takes. */
const BITRATE = 1_650_000;
/** Counted from the end: 1 is the last. */
const WHOLE_FRAMES = [4, 2, 1];
const CANNOT = 'This browser can’t make the reel. Try the phone’s main browser, up to date, or the laptop.';
const BROKE_OFF = 'The browser stopped part-way through making the reel. Keep this page open and in front, and try again.';

const stopped = () => new DOMException('stopped', 'AbortError');

let last: Promise<unknown> = Promise.resolve();

/**
 * Makes the cut. `onProgress` is told how far along it is, 0 to 1. Rejects with a ReelError when it
 * can't be made, with why, and with a DOMException named `AbortError` when `signal` stops it.
 * One at a time: a second waits for the first, because a phone hasn't room for two.
 */
export function makeCut(plan: ReelPlan, shape: Shape, onProgress: (done: number) => void = () => {}, signal?: AbortSignal): Promise<MadeCut> {
  const work = last.then(() => make(structuredClone(plan), shape, onProgress, signal));
  last = work.catch(() => {});
  return work;
}

async function make(plan: ReelPlan, shape: Shape, onProgress: (done: number) => void, signal?: AbortSignal): Promise<MadeCut> {
  if (signal?.aborted) throw stopped();
  if (typeof VideoEncoder === 'undefined') throw new ReelError(CANNOT);
  const { w, h } = SHAPES[shape];
  const canvas = document.createElement('canvas');
  let failed: Error | null = null;
  const stage = createStage(canvas, shape, { failed: (e) => { failed = e; } });
  // Whatever is being waited for when it is stopped, the waiting ends there.
  let onStop = () => {};
  const halt = new Promise<never>((_, no) => { onStop = () => no(stopped()); });
  halt.catch(() => {});
  signal?.addEventListener('abort', onStop, { once: true });
  const unlessStopped = <T>(work: Promise<T>) => Promise.race([work, halt]);
  let cancel = async () => {};
  try {
    const { BufferTarget, Mp4OutputFormat, Output, VideoSample, VideoSampleSource, canEncodeVideo } = await unlessStopped(mediabunny());
    if (!(await unlessStopped(canEncodeVideo('avc', { width: w, height: h, bitrate: BITRATE })))) throw new ReelError(CANNOT);
    await unlessStopped(stage.load(plan));
    onProgress(0.04);

    const copier = copierOf(canvas);
    if (!copier) throw new ReelError(CANNOT);
    const drawn = async (t: number) => {
      do {
        await unlessStopped(stage.draw(t));
        if (failed) throw failed;
      } while (!copier.copy());
      return copier.pixels;
    };
    const still = await unlessStopped(asPhoto(await drawn(0), w, h));
    if (!still) throw new ReelError(BROKE_OFF);

    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    cancel = () => output.cancel();
    // It is only ever played from its start, so it needs few whole frames, and what they would weigh goes to the rest.
    const film = new VideoSampleSource({ codec: 'avc', bitrate: BITRATE, keyFrameInterval: 5 });
    output.addVideoTrack(film, { frameRate: REEL_FPS });
    output.setMetadataTags({});
    await unlessStopped(output.start());

    const frames = Math.round(reelSecs(plan) * REEL_FPS);
    for (let n = 0; n < frames; n++) {
      const frame = new VideoSample(await drawn(n / REEL_FPS), {
        format: 'RGBX', codedWidth: w, codedHeight: h, timestamp: n / REEL_FPS, duration: 1 / REEL_FPS,
      });
      // The end of the reel fades into its own start, which an encoder short of room leaves smeared, and the
      // reel would jump each time it came round. So the last few are asked for as whole frames.
      const taken = film.add(frame, WHOLE_FRAMES.includes(frames - n) ? { keyFrame: true } : undefined);
      // It waits when the encoder is behind. By the end of it the encoder has its own copy, and the pixels can be used again.
      await unlessStopped(inTime(taken, 60, () => new ReelError(BROKE_OFF))).finally(() => frame.close());
      onProgress(0.04 + 0.94 * ((n + 1) / frames));
      await breath();
      if (signal?.aborted) throw stopped();
    }
    await unlessStopped(inTime(output.finalize(), 60, () => new ReelError(BROKE_OFF)));
    cancel = async () => {};
    const buffer = output.target.buffer;
    if (!buffer) throw new ReelError(BROKE_OFF);
    const full = new Uint8Array(buffer);
    if (full.length > MAX_FULL_BYTES) throw new ReelError('The reel came out too big for the site. Take out a shot or two and try again.');
    const facts = checkWhole(full); // the server's own check, said before anything is sent
    if (facts.w !== w || facts.h !== h || facts.sound) throw new ReelError(CANNOT);
    onProgress(1);
    return { still, full, w, h, secs: Math.round(facts.secs * 100) / 100 };
  } catch (e) {
    if (signal?.aborted) throw stopped();
    if (e instanceof ReelError) throw e;
    console.error('reel:', e);
    throw new ReelError(BROKE_OFF);
  } finally {
    signal?.removeEventListener('abort', onStop);
    void cancel().catch(() => {});
    stage.dispose();
  }
}

/** Lets the page answer a tap between frames. A plain timer would run once a second whenever the page isn't in front. */
function breath(): Promise<void> {
  return new Promise((ok) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => { port1.close(); ok(); };
    port2.postMessage(0);
  });
}
