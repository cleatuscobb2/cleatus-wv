/**
 * A shot's video: opened over the network, and its frames read one after another as they are needed.
 *
 * Read with Mediabunny and the browser's own decoder, and not from a <video>: a <video> can't be
 * asked for one exact frame, and a finished cut has to have the right one in every place. Only
 * the part of the file that is wanted is fetched, and only a few frames are open at any time.
 */
import type { CanvasSink, Input, InputVideoTrack, WrappedCanvas } from 'mediabunny';
import { ReelError, inTime } from './errors.ts';
import type { Size } from './framing.ts';
import { letGo } from './pictures.ts';

export interface Film {
  size: Size;
  /** The time its first frame has, which isn't always nought, and how long it runs from there. */
  first: number;
  secs: number;
  /** A reader of its frames: every use of it has its own. */
  sink(): CanvasSink;
  close(): void;
}

let loading: Promise<typeof import('mediabunny')> | null = null;
/** Mediabunny is large, so it is fetched the first time a video is read or a cut is made. */
export function mediabunny(): Promise<typeof import('mediabunny')> {
  loading ??= import('mediabunny').catch(() => {
    loading = null;
    throw new ReelError('The part of the site that makes videos couldn’t be fetched. Check the connection and try again.');
  });
  return loading;
}

/** Frames read ahead of the one on show. */
const AHEAD = 4;

/** Said to whoever was waiting for a frame of a shot that is no longer wanted. Nothing is wrong with the video. */
export class PutAway extends ReelError {}

/**
 * Opens a video on the site. `name` is what to call it if that can't be done ("Shot 3’s video").
 * `again` is for one that couldn't be had before: the browser is not to answer from memory.
 */
export async function openFilm(src: string, name: string, again = false): Promise<Film> {
  if (typeof VideoDecoder === 'undefined') throw new ReelError('This browser can’t open the videos in a reel. Try the phone’s main browser, up to date, or the laptop.');
  const { CanvasSink, Input, MP4, QTFF, UrlSource } = await mediabunny();
  const input: Input = new Input({
    formats: [MP4, QTFF],
    source: new UrlSource(src, {
      ...(again ? { requestInit: { cache: 'no-cache' as const } } : {}),
      // Left to itself it tries again for ever, and somebody would be left waiting for a video that isn't there.
      getRetryDelay: (tries) => (tries > 3 ? null : tries * 0.5),
      // Room for the longest video the site has, in case a server only gives a file whole.
      maxCacheSize: 24 * 1024 * 1024,
      handleUnhandledError: () => {}, // it is thrown again by the next read
    }),
  });
  const unread = () => new ReelError(`${name} couldn’t be fetched. Check the connection, or swap it for another.`);
  try {
    let track: InputVideoTrack | null;
    let first: number;
    let secs: number;
    try {
      [track, first, secs] = await inTime((async () => {
        const t = await input.getPrimaryVideoTrack();
        const from = t ? await t.getFirstTimestamp() : 0;
        return [t, from, t ? (await t.computeDuration()) - from : 0] as const;
      })(), 45, unread) as [InputVideoTrack | null, number, number];
    } catch (e) {
      // Worth telling apart: one is mended by trying again, the other only by another video.
      if (String(e).includes(': 404')) throw new ReelError(`${name} isn’t on the site. One added just now is there in a few minutes. If it wasn’t, swap it for another.`);
      throw unread();
    }
    if (!track || !(secs > 0) || !(await track.canDecode())) throw new ReelError(`${name} is a kind this browser can’t open. Swap it for another.`);
    const size = { w: track.displayWidth, h: track.displayHeight };
    return { size, first, secs, sink: () => new CanvasSink(track, { poolSize: AHEAD + 2 }), close: () => input.dispose() };
  } catch (e) {
    input.dispose();
    throw e;
  }
}

/** One shot's way through its video, from the second it starts at. */
export class Reading {
  private frames: AsyncGenerator<WrappedCanvas, void, unknown> | null = null;
  /** The frame on show and those after it. */
  private line: WrappedCanvas[] = [];
  private canvases = new Set<WrappedCanvas['canvas']>();
  private opened = 0;
  private passed = false;
  private over = false;
  private busy = false;
  private wrong: unknown = null;
  /** Goes up each time the reading starts again, so that a frame still on its way for the last one is dropped. */
  private go = 0;
  private waiting: (() => void)[] = [];
  private film: Film;
  private from: number;
  private name: string;

  constructor(film: Film, from: number, name: string) {
    this.film = film;
    // A shot that starts at the very end, or runs past it, holds the last frame.
    this.from = film.first + Math.min(Math.max(0, from), Math.max(0, film.secs - 0.1));
    this.name = name;
  }

  /** The frame `secs` into the shot, as soon as it is there. */
  async at(secs: number): Promise<WrappedCanvas> {
    this.seek(this.from + secs);
    const go = this.go;
    return inTime((async () => {
      for (;;) {
        const frame = this.pick(this.from + secs);
        if (frame) return frame;
        await new Promise<void>((ok) => { this.waiting.push(ok); });
        if (go !== this.go) throw new PutAway(`${this.name} was put away.`);
      }
    })(), 30, () => new ReelError(`${this.name} stopped coming. Check the connection and try again.`));
  }

  /** The nearest frame to `secs` there is now, never waiting: null when there is none yet. */
  soonest(secs: number): WrappedCanvas | null {
    this.seek(this.from + secs);
    return this.pick(this.from + secs) ?? this.line[0] ?? null;
  }

  /** Has the shot's first frames read before they are wanted. */
  warm(): void { if (!this.frames) this.seek(this.from); }

  /** Lets go of the decoder and every frame. It can be asked again later. */
  rest(): void {
    if (!this.frames) return;
    this.go++;
    // It may be in the middle of a frame; it stops after that one.
    void this.frames.return().catch(() => {});
    this.frames = null;
    this.line = [];
    this.canvases.forEach(letGo);
    this.canvases.clear();
    this.wrong = null;
    this.wake();
  }

  /** Starts reading at `time`, unless it is already on its way there. */
  private seek(time: number): void {
    const last = this.line.at(-1);
    const behind = this.frames && (time < this.opened - 1e-4 || (this.passed && this.line.length > 0 && time < this.line[0].timestamp - 1e-4));
    const farAhead = this.frames && !this.over && last && time > last.timestamp + 1;
    if (behind || farAhead) this.rest();
    if (!this.frames) {
      this.frames = this.film.sink().canvases(time);
      this.opened = time;
      this.passed = this.over = this.busy = false;
    }
    void this.read();
  }

  /** The last frame that starts by `time`, once the one after it is there to say so. */
  private pick(time: number): WrappedCanvas | null {
    if (this.wrong) throw this.wrong instanceof ReelError ? this.wrong : new ReelError(`${this.name} couldn’t be read. Check the connection, or swap it for another.`);
    while (this.line.length > 1 && this.line[1].timestamp <= time + 1e-4) { this.line.shift(); this.passed = true; }
    void this.read();
    if (this.line.length > 1 || (this.over && this.line.length)) return this.line[0];
    if (this.over) throw new ReelError(`${this.name} has no pictures there. Move where it starts.`);
    return null;
  }

  private async read(): Promise<void> {
    if (this.busy || !this.frames) return;
    this.busy = true;
    const { go, frames } = this;
    try {
      while (go === this.go && !this.over && this.line.length < AHEAD) {
        const { value, done } = await frames.next();
        if (go !== this.go) { if (value) letGo(value.canvas); return; }
        if (done || !value) this.over = true;
        else { this.line.push(value); this.canvases.add(value.canvas); }
        this.wake();
      }
    } catch (e) {
      if (go === this.go) { this.wrong = e; this.wake(); }
    } finally {
      if (go === this.go) this.busy = false;
    }
  }

  private wake(): void { for (const ok of this.waiting.splice(0)) ok(); }
}
