/**
 * A reel on a canvas: any moment of it, exactly, or the whole of it playing on a loop.
 *
 * What is on the screen when is `frameAt` in ../../reel.ts, and this follows it. The editor's
 * preview and the finished cut (make.ts) are both this same stage, so what is seen is what is made.
 * It goes in steps of a frame (REEL_FPS) even when it plays, for the same reason.
 */
import { REEL_FPS, SHAPES, frameAt, timeline, type Frame, type Moment, type ReelPlan, type Shape, type Shot } from '../../reel.ts';
import { ReelError, inTime } from './errors.ts';
import { Reading, openFilm, type Film } from './films.ts';
import { closeAt, drift, inView, pieceNeeded, sameShape, wholeAt, within, wordsGoHigh, CLOSEST, type Box, type Size } from './framing.ts';
import { drawWords, lettersReady, type Placed } from './lettering.ts';
import { NO_DRAWING, Painter, type Layer, type Laid } from './paint.ts';
import { cutOut, fetchPicture, letGo, softCopy, withPicture } from './pictures.ts';

export interface Stage {
  /**
   * Fetches what the plan needs and isn't here yet. Resolves when any moment of it can be drawn,
   * and until then the plan before it stays; rejects with a ReelError when something can't be had.
   * One that is still going when another is asked for gives way to it. Draws nothing by itself.
   */
  load(plan: ReelPlan): Promise<void>;
  /** That moment, exactly: a video shot waits for its frame. Stops the playing. One not yet drawn gives way to the next. */
  draw(t: number): Promise<void>;
  /** In real time, on a loop, from `from` or from where it is. */
  play(from?: number): void;
  pause(): void;
  readonly playing: boolean;
  /** Gives back the graphics chip, the videos and the pictures. The canvas can be given to another stage. */
  dispose(): void;
}

/** A shot's photograph on the graphics chip: the piece of it there is, and the whole photograph's size. */
interface Skin { texture: WebGLTexture; piece: Box; pic: Size }

interface View {
  shot: Shot;
  /** The slow movement, and the look. */
  way: [number, number];
  look: ReelPlan['look'];
  /** Where its words stand, for as long as it is on the screen. */
  high: boolean;
  /** One or the other. */
  skin: Skin | null;
  film: { reading: Reading; size: Size; texture: WebGLTexture | null; shown: unknown } | null;
  soft: Skin | null;
}
interface Scene { plan: ReelPlan; line: ReturnType<typeof timeline>; total: number; views: View[]; words: Map<string, { texture: WebGLTexture; box: Box }> }

/** What is in the canvas's hands after its stage has gone: how to have its graphics chip back. A canvas only ever has one. */
const givenBack = new WeakMap<HTMLCanvasElement, WEBGL_lose_context>();

const WHOLE: Box = { x: 0, y: 0, w: 1, h: 1 };
const GRAINS = 6;
/** The title is on the first shot and the last, and may stand in a different place on each. */
const wordsKey = (w: Placed) => JSON.stringify([w.high, w.big, w.text, w.small]);

/** Does `work` for each of `items`, a few at a time: a dozen photographs opened at once is more than a phone has room for. */
async function fewAtATime<T, R>(items: readonly T[], work: (item: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  let failed = false;
  await Promise.all([0, 1, 2].map(async () => {
    while (next < items.length && !failed) {
      const i = next++;
      try { out[i] = await work(items[i], i); } catch (e) { failed = true; throw e; }
    }
  }));
  return out;
}

/** Things fetched once and kept while a plan has them. One that failed is forgotten, so it can be asked for again. */
class Kept<T> {
  private things = new Map<string, Promise<T>>();
  private free: (t: T) => void;
  constructor(free: (t: T) => void = () => {}) { this.free = free; }
  get(key: string, make: () => Promise<T>): Promise<T> {
    let it = this.things.get(key);
    if (!it) {
      it = make();
      this.things.set(key, it);
      it.catch(() => { if (this.things.get(key) === it) this.things.delete(key); });
    }
    return it;
  }
  keepOnly(keys: ReadonlySet<string>): void {
    for (const [key, it] of this.things) if (!keys.has(key)) { this.things.delete(key); it.then(this.free, () => {}); }
  }
  /** When what they were has already gone. */
  forget(): void { this.things.clear(); }
}

export function createStage(canvas: HTMLCanvasElement, shape: Shape, on: { time?(t: number): void; failed?(e: Error): void } = {}): Stage {
  const screen: Size = { ...SHAPES[shape] };
  const stop = new AbortController();
  let gone = false;
  let painter: Painter | null = null;
  let scene: Scene | null = null;
  let playing = false;
  let at = 0;
  let raf = 0;
  let before: number | null = null;
  /** The newest `load` and `draw`: an older one gives way. */
  let loads = 0;
  let draws = 0;
  let latest: Promise<void> | null = null;
  let wanted: ReelPlan | null = null;
  /** Draws asked for and not yet done. */
  let drawing = 0;
  /** The frame last painted while playing, so that none is painted twice. */
  let shown: { scene: Scene; n: number } | null = null;
  let lane: Promise<void> = Promise.resolve();

  const blobs = new Kept<Blob>();
  const skins = new Kept<Skin>((s) => painter?.drop(s.texture));
  const films = new Kept<Film>((f) => f.close());

  /* ---- the graphics chip, which a phone may take away at any time ---- */

  canvas.width = screen.w;
  canvas.height = screen.h;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
  let surface: Promise<void>;
  let surfaceBack: (() => void) | null = null;
  const waitForSurface = (secs: number) => {
    if (surfaceBack) return; // it is being waited for already, and those waiting must be told by the same promise
    surface = inTime(new Promise<void>((ok) => { surfaceBack = ok; }), secs, () => new ReelError('The browser stopped drawing the reel. Open this page again.'));
    surface.catch(() => {}); // whoever draws next is told
  };
  const start = () => {
    try {
      painter = new Painter(gl!, screen);
      surfaceBack?.();
      surfaceBack = null;
    } catch (e) {
      surface = Promise.reject(e);
      surface.catch(() => {});
    }
  };
  const onLost = (e: Event) => {
    e.preventDefault(); // or it would never come back
    if (gone) return;
    painter = null;
    skins.forget();
    for (const v of scene?.views ?? []) v.film?.reading.rest();
    waitForSurface(10);
    surface.catch((why) => { if (!gone && !painter) { playing = false; on.failed?.(why); } });
  };
  const onBack = () => {
    if (gone) return;
    scene = null;
    start();
    // Everything that was on it has gone too. The pictures are still here, and only have to be handed over again.
    // A draw that was waiting goes on by itself once they are.
    if (wanted) load(wanted).then(() => { if (!playing && !drawing) return draw(at); }).catch((e) => { if (!gone) on.failed?.(e); });
  };
  if (!gl) surface = Promise.reject(new ReelError(NO_DRAWING));
  else {
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onBack);
    surface = Promise.resolve();
    if (gl.isContextLost()) {
      waitForSurface(10);
      const last = givenBack.get(canvas);
      givenBack.delete(canvas);
      // Asked for until it comes: the loss itself is told of a moment later, and it can't be had back before that.
      const asking = setInterval(() => { if (gone || !gl.isContextLost()) clearInterval(asking); else last?.restoreContext(); }, 50);
    } else start();
  }
  surface.catch(() => {});

  /* ---- what the plan needs ---- */

  const skinKey = (s: Shot, pic: 'piece' | 'whole' | 'soft') => (pic === 'piece' ? `${s.src} ${s.focus.join()}` : `${s.src} ${pic}`);

  function skin(shot: Shot, kind: 'piece' | 'whole' | 'soft', name: string): Promise<Skin> {
    return skins.get(skinKey(shot, kind), async () => {
      const blob = await blobs.get(shot.src, () => fetchPicture(shot.src, name, stop.signal));
      const cut = await withPicture(blob, name, (img, pic) => {
        if (kind === 'soft') return { canvas: softCopy(img, pic), piece: WHOLE, pic };
        if (kind === 'whole') {
          const fits = { w: screen.w, h: screen.h };
          const scale = Math.min(1, fits.w / pic.w, fits.h / pic.h);
          return { canvas: cutOut(img, pic, WHOLE, { w: Math.max(1, Math.round(pic.w * scale)), h: Math.max(1, Math.round(pic.h * scale)) }), piece: WHOLE, pic };
        }
        const { piece, size } = pieceNeeded(pic, screen, shot.focus);
        return { canvas: cutOut(img, pic, piece, size), piece, pic };
      });
      if (!painter) throw new ReelError('The browser stopped drawing the reel. Open this page again.');
      const texture = painter.take(cut.canvas);
      letGo(cut.canvas);
      return { texture, piece: cut.piece, pic: cut.pic };
    });
  }

  async function prepare(plan: ReelPlan, i: number): Promise<View> {
    const shot = plan.shots[i];
    const line = timeline(plan)[i];
    const secs = line.gone - line.seen;
    const look = shot.look ?? plan.look;
    if (shot.video) {
      const name = `Shot ${i + 1}’s video`;
      const film = await films.get(shot.video, () => openFilm(shot.video!, name));
      const whole = shot.whole && !sameShape(film.size, screen);
      // The soft copy behind a moving picture stands still. It is made from the video's own still.
      const soft = whole ? await skin(shot, 'soft', `Shot ${i + 1}’s picture`) : null;
      return { shot, look, way: drift(i, secs, whole ? 'whole' : 'video'), high: wordsGoHigh(shot, film.size, screen), skin: null, soft, film: { reading: new Reading(film, shot.from ?? 0, name), size: film.size, texture: null, shown: null } };
    }
    const name = `Shot ${i + 1}’s photo`;
    const soft = shot.whole ? await skin(shot, 'soft', name) : null;
    const whole = !!soft && !sameShape(soft.pic, screen);
    const photo = await skin(shot, whole ? 'whole' : 'piece', name);
    return { shot, look, way: drift(i, secs, whole ? 'whole' : null), high: wordsGoHigh(shot, photo.pic, screen), skin: photo, soft: whole ? soft : null, film: null };
  }

  function letGoOfViews(old: Scene | null): void {
    for (const v of old?.views ?? []) restFilm(v);
    for (const w of old?.words.values() ?? []) painter?.drop(w.texture);
  }

  async function bring(plan: ReelPlan, mine: number): Promise<void> {
    await surface;
    const [views] = await Promise.all([fewAtATime(plan.shots, (_, i) => prepare(plan, i)), lettersReady(JSON.stringify(plan.shots.map((s) => [s.words, s.small]).concat([[plan.title]])))]);
    if (gone || mine !== loads) return;
    if (!painter) { await surface; return bring(plan, mine); } // it was taken away meanwhile, and these pictures with it
    const line = timeline(plan);
    const words: Scene['words'] = new Map();
    plan.shots.forEach((_, i) => {
      const said = frameAt(plan, (line[i].start + line[i].end) / 2).words;
      const w = said && { ...said, high: views[i].high };
      if (!w || words.has(wordsKey(w))) return;
      const { canvas: letters, box } = drawWords(w, screen);
      words.set(wordsKey(w), { texture: painter!.take(letters), box });
      letGo(letters);
    });
    const old = scene;
    scene = { plan, line, total: line.at(-1)!.gone, views, words };
    letGoOfViews(old);
    blobs.keepOnly(new Set(plan.shots.map((s) => s.src)));
    films.keepOnly(new Set(plan.shots.flatMap((s) => s.video ?? [])));
    skins.keepOnly(new Set(views.flatMap((v) => [v.soft && skinKey(v.shot, 'soft'), v.skin && skinKey(v.shot, v.soft ? 'whole' : 'piece')]).filter((k) => k !== null)));
    at = Math.min(at, scene.total);
  }

  function load(plan: ReelPlan): Promise<void> {
    if (gone) return Promise.resolve();
    const mine = ++loads;
    wanted = structuredClone(plan); // the editor goes on changing its own
    const work = bring(wanted, mine);
    latest = work;
    return work.then(
      () => { if (!gone && mine !== loads) return latest!.catch(() => {}); },
      // An older one's trouble is nobody's business once a newer plan has been asked for.
      (e) => { if (gone) return; if (mine !== loads) return latest!.catch(() => {}); throw e; },
    );
  }

  /* ---- one frame ---- */

  function restFilm(v: View): void {
    if (!v.film) return;
    v.film.reading.rest();
    if (v.film.texture) painter?.drop(v.film.texture);
    v.film.texture = v.film.shown = null;
  }

  /** How a shot lies on the screen at a moment. `frame` is a video's, when it is one. */
  function layer(v: View, m: Moment, frame: { canvas: HTMLCanvasElement | OffscreenCanvas } | null): Layer {
    const close = closeAt(v.way, m.along);
    if (v.film && frame && v.film.shown !== frame) {
      v.film.texture = painter!.take(frame.canvas, v.film.texture);
      v.film.shown = frame;
    }
    const picture = v.film ? v.film.texture! : v.skin!.texture;
    const pic = v.film?.size ?? v.skin!.pic;
    if (v.soft) {
      return {
        picture, look: v.look, view: WHOLE,
        // What lies behind goes the other way, which sets the picture a little in front of it.
        whole: { at: wholeAt(pic, screen, close, Math.max(...v.way)), soft: v.soft.texture, view: inView(v.soft.pic, screen, v.shot.focus, CLOSEST - (close - 1)) },
      };
    }
    return { picture, look: v.look, view: within(inView(pic, screen, v.shot.focus, close), v.skin?.piece ?? WHOLE) };
  }

  function paint(s: Scene, f: Frame, t: number, got: ({ canvas: HTMLCanvasElement | OffscreenCanvas } | null)[]): void {
    // There are only ever words while one shot is on the screen by itself, so they are that shot's.
    const w = f.words && s.words.get(wordsKey({ ...f.words, high: s.views[f.a.shot].high }));
    const words: Laid | null = w ? { texture: w.texture, at: w.box, shown: f.words!.alpha } : null;
    painter!.paint({
      a: layer(s.views[f.a.shot], f.a, got[0]),
      b: f.b && layer(s.views[f.b.shot], f.b, got[1]),
      join: f.join, mix: f.mix, words, grain: Math.floor(t * REEL_FPS + 1e-6) % GRAINS,
    });
  }

  /** Has the next shot's video begin to be read, and lets go of those not on the screen: a phone can only have a few open. */
  function tend(s: Scene, f: Frame): void {
    const next = ((f.b?.shot ?? f.a.shot) + 1) % s.views.length;
    s.views.forEach((v, i) => {
      if (i === f.a.shot || i === f.b?.shot) return;
      if (i !== next) restFilm(v);
      else if (!f.b || f.join === 'loop') v.film?.reading.warm();
    });
  }

  const readingOf = (s: Scene, m: Moment | null) => (m && s.views[m.shot].film?.reading) ?? null;

  function draw(t: number): Promise<void> {
    if (gone) return Promise.resolve();
    pause();
    const mine = ++draws;
    drawing++;
    const work = lane.then(async () => {
      for (;;) {
        if (gone || mine !== draws) return;
        await surface;
        if (!scene) await latest;
        const s = scene;
        if (!s) return;
        const f = frameAt(s.plan, t);
        let got: (Awaited<ReturnType<Reading['at']>> | null)[];
        try {
          got = await Promise.all([f.a, f.b].map((m) => readingOf(s, m)?.at(m!.secs) ?? null));
        } catch (e) {
          if (s !== scene) continue; // the plan changed under it, and its videos were put away
          throw e;
        }
        if (gone || mine !== draws) return;
        if (s !== scene || !painter) continue;
        paint(s, f, t, got);
        // Taken away in the middle of it: what was drawn is nothing. The browser says so a moment later, and then it is waited for.
        if (gl!.isContextLost()) { await new Promise((ok) => { setTimeout(ok, 20); }); continue; }
        tend(s, f);
        at = t;
        return;
      }
    });
    lane = work.catch(() => {}).then(() => { drawing--; });
    return work;
  }

  function tick(now: number): void {
    if (!playing || gone) return;
    raf = requestAnimationFrame(tick);
    // After a while out of sight it goes on from where it was, and doesn't leap.
    const step = before === null ? 0 : Math.min(0.1, (now - before) / 1000);
    before = now;
    const s = scene;
    if (!s || !painter) return;
    try {
      const next = (at + step) % s.total;
      const t = Math.floor(next * REEL_FPS + 1e-6) / REEL_FPS;
      const f = frameAt(s.plan, t);
      const got = [f.a, f.b].map((m) => readingOf(s, m)?.soonest(m!.secs) ?? null);
      // A video with nothing to show yet holds the reel where it is for that moment.
      if ([f.a, f.b].some((m, i) => readingOf(s, m) && !got[i])) return;
      const n = Math.floor(next * REEL_FPS + 1e-6);
      if (shown?.scene !== s || shown.n !== n) { paint(s, f, t, got); tend(s, f); shown = { scene: s, n }; }
      at = next;
      on.time?.(at);
    } catch (e) {
      pause();
      on.failed?.(e instanceof Error ? e : new Error(String(e)));
    }
  }

  function play(from?: number): void {
    if (gone) return;
    draws++; // one still waiting for its frame is no longer wanted
    if (from !== undefined) at = scene ? ((from % scene.total) + scene.total) % scene.total : Math.max(0, from);
    playing = true;
    before = shown = null;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(tick);
  }

  function pause(): void {
    playing = false;
    cancelAnimationFrame(raf);
  }

  function dispose(): void {
    if (gone) return;
    pause();
    gone = true;
    stop.abort();
    letGoOfViews(scene);
    scene = shown = wanted = null;
    const nothing: ReadonlySet<string> = new Set();
    blobs.keepOnly(nothing);
    films.keepOnly(nothing);
    skins.forget(); // they go with the graphics chip
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onBack);
    surfaceBack?.();
    painter = null;
    const lose = gl && !gl.isContextLost() ? gl.getExtension('WEBGL_lose_context') : null;
    if (lose) {
      givenBack.set(canvas, lose);
      // Another stage may be put on this canvas (React does it to try a page out), and only a loss that was answered can be undone.
      canvas.addEventListener('webglcontextlost', (e) => e.preventDefault(), { once: true });
      lose.loseContext();
    }
  }

  return { load, draw, play, pause, get playing() { return playing; }, dispose };
}
