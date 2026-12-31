/**
 * A reel on a canvas: any moment of it, exactly, or the whole of it playing on a loop.
 *
 * What is on the screen when is `frameAt` in ../../reel.ts, and this follows it. The editor's
 * preview and the finished cut (make.ts) are both this same stage, so what is seen is what is made.
 * It goes in steps of a frame (REEL_FPS) even when it plays, for the same reason.
 *
 * They differ in one thing. A finished cut may not have a hole in it, so its stage waits for
 * everything and refuses when something can't be had. The preview is for looking at meanwhile: with
 * `standing` given, nothing is waited for longer than half a second. A shot that isn't here yet, or
 * can't be had, is a plain dark card with its words, and is drawn as soon as it comes.
 */
import { FLY_SECS, FLY_SHARED, REEL_FPS, SHAPES, frameAt, latestStart, smooth, timeline, type Frame, type Moment, type ReelPlan, type Shape, type Shot } from '../../reel.ts';
import { ReelError, inTime } from './errors.ts';
import { PutAway, Reading, openFilm, type Film } from './films.ts';
import { closeAt, drift, inView, mixed, pieceNeeded, pointIn, sameShape, seen, sizeOf, wholeAt, within, wordsGoHigh, CLOSEST, type Box, type Size } from './framing.ts';
import { drawWords, lettersReady, type Placed } from './lettering.ts';
import { NO_DRAWING, Painter, type Layer, type Laid, type Painting } from './paint.ts';
import { cutOut, fetchPicture, gate, letGo, nextTry, softCopy, withPicture } from './pictures.ts';

export interface Stage {
  /**
   * Fetches what the plan needs and isn't here yet. Resolves when any moment of it can be drawn,
   * and until then the plan before it stays; rejects with a ReelError when something can't be had.
   * One that is still going when another is asked for gives way to it. Draws nothing by itself, but
   * for the preview, which draws the moment it stands at again when more of it has come.
   */
  load(plan: ReelPlan): Promise<void>;
  /** That moment, exactly: a video shot waits for its frame. Stops the playing. One not yet drawn gives way to the next. */
  draw(t: number): Promise<void>;
  /** In real time, on a loop, from `from` or from where it is. */
  play(from?: number): void;
  pause(): void;
  readonly playing: boolean;
  /** Whether the graphics chip has been taken away and isn't back. */
  readonly lost: boolean;
  /** Gives back the graphics chip, the videos and the pictures. The canvas can be given to another stage. */
  dispose(): void;
}

/** How the preview stands. Shots are told by their `src`. */
export interface Standing {
  /** Something is on its way: a photo, a video, the letters. */
  getting: boolean;
  /** The shots still being asked for, and the shots that couldn't be had and are asked for again now and then. */
  coming: ReadonlySet<string>;
  missing: ReadonlySet<string>;
  /** Why nothing at all can be shown. It may be over by itself, and is null again then. */
  broken: Error | null;
}

export interface Told {
  /** Where it is, while it plays. */
  time?(t: number): void;
  /** It stopped, and why. Not used when there is `standing`. */
  failed?(e: Error): void;
  /** Makes this a preview (above). Told each time it changes. */
  standing?(s: Standing): void;
}

/** A shot's photograph on the graphics chip: the piece of it there is, and the whole photograph's size. */
interface Skin { texture: WebGLTexture; piece: Box; pic: Size }

/** A video as it is being read, and its last frame on the graphics chip. */
interface Moving { of: Film; start: number; reading: Reading; size: Size; texture: WebGLTexture | null; shown: unknown }

/** What has a video to be read: a shot, or the flight that brings one in. */
interface Holder { film: Moving | null }

interface View extends Holder {
  shot: Shot;
  /** The slow movement, and the look. */
  way: [number, number];
  look: ReelPlan['look'];
  /** Where its words stand, for as long as it is on the screen. */
  high: boolean;
  /** This or a film. A shot with neither is the dark card. */
  skin: Skin | null;
  soft: Skin | null;
  /** What a photo beside a flight keeps to: that part of it the flight shows, when it is first and last seen. */
  parts: readonly [Box, Box] | null;
}
interface Scene {
  plan: ReelPlan;
  line: ReturnType<typeof timeline>;
  total: number;
  views: View[];
  /** The flight that brings each shot in, for those that have one. It is had by itself: a photo doesn't wait for it, or go with it. */
  flights: Holder[];
  /** Whether the letters are here, and the words drawn with them so far. */
  lettered: boolean;
  words: Map<string, { texture: WebGLTexture; box: Box }>;
}

/** What is in the canvas's hands after its stage has gone: how to have its graphics chip back. A canvas only ever has one. */
const givenBack = new WeakMap<HTMLCanvasElement, WEBGL_lose_context>();
/** The canvases that have a stage now. */
const taken = new WeakSet<HTMLCanvasElement>();
function giveBack(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext): void {
  if (taken.has(canvas)) return;
  if (gl.isContextLost()) {
    // It has gone already. If the browser hands it back after all, there is nobody here to use it.
    canvas.addEventListener('webglcontextrestored', () => giveBack(canvas, gl), { once: true });
    return;
  }
  const lose = gl.getExtension('WEBGL_lose_context');
  if (!lose) return;
  givenBack.set(canvas, lose);
  // Another stage may be put on this canvas (React does it to try a page out), and only a loss that was answered can be undone.
  canvas.addEventListener('webglcontextlost', (e) => e.preventDefault(), { once: true });
  lose.loseContext();
}

const WHOLE: Box = { x: 0, y: 0, w: 1, h: 1 };
const GRAINS = 6;
/** The longest the preview waits for anything, in seconds: shorter waits than this are not worth a dark card. */
const PATIENCE = 0.5;
/** And when there is nothing on the screen yet, for its first shot. */
const FIRST = 3;
/** How long the graphics chip may be away before it is said. It is still welcome after that. */
const AWAY = 10;
/** Said while a cut is being made, where a button to try again is beside it. The preview says it in its own words. */
class Stopped extends ReelError { constructor() { super('The browser stopped drawing the reel. Press Try again.'); } }

const after = (secs: number) => new Promise<void>((ok) => { setTimeout(ok, secs * 1000); });
/** What a shot is made of, whatever is done with it. */
const sourceOf = (s: Shot) => s.video ?? s.src;
const sourcesOf = (plan: ReelPlan) => plan.shots.flatMap((s) => (s.flight ? [sourceOf(s), s.flight.video] : [sourceOf(s)]));
const cardFor = (shot: Shot): View => ({ shot, look: 'as-shot', way: [1, 1], high: false, skin: null, film: null, soft: null, parts: null });
/** The title is on the first shot and the last, and may stand in a different place on each. */
const wordsKey = (w: Placed) => JSON.stringify([w.high, w.big, w.text, w.small]);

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
  keepOnly(keys: ReadonlySet<string>): void { this.drop((key) => !keys.has(key)); }
  drop(which: (key: string) => boolean): void {
    for (const [key, it] of this.things) if (which(key)) { this.things.delete(key); it.then(this.free, () => {}); }
  }
  /** When what they were has already gone. */
  forget(): void { this.things.clear(); }
}

export function createStage(canvas: HTMLCanvasElement, shape: Shape, on: Told = {}): Stage {
  const screen: Size = { ...SHAPES[shape] };
  const preview = !!on.standing;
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
  let wantedText = '';
  /** Draws asked for and not yet done, and whether something came meanwhile that they may have missed. */
  let drawing = 0;
  let stale = false;
  /** The frame last painted while playing, so that none is painted twice. */
  let shown: { scene: Scene; n: number } | null = null;
  let lane: Promise<void> = Promise.resolve();

  /* What the preview has to say, and what it still has to ask for. */
  let dark: WebGLTexture | null = null;
  let broken: Error | null = null;
  let lastSaid = '';
  /** By `sourcesOf`: still on their way, on their way for so long that they aren't waited for, and not to be had. */
  const pending = new Set<string>();
  const slow = new Set<string>();
  const misses = new Set<string>();
  /** A video's frame that is wanted now isn't here yet, and since when the playing has been held for it. */
  let late = false;
  let held: number | null = null;
  let tries = 0;
  let clock: ReturnType<typeof setTimeout> | undefined;
  let askedAt = 0;

  // A phone hasn't room for a dozen photographs opened at once, and a slow line is better used for the first few.
  const fetching = gate(4);
  const opening = gate(3);
  /** The photographs being fetched, so that one no longer wanted can be stopped. */
  const fetches = new Map<string, AbortController>();
  const blobs = new Kept<Blob>();
  const skins = new Kept<Skin>((s) => painter?.drop(s.texture));
  const films = new Kept<Film>((f) => f.close());

  /* ---- the graphics chip, which a phone may take away at any time ---- */

  taken.add(canvas);
  canvas.width = screen.w;
  canvas.height = screen.h;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
  let surfaceBack: (() => void) | null = null;
  const waitForSurface = (secs: number) => {
    if (surfaceBack) return; // it is being waited for already, and those waiting must be told by the same promise
    surface = inTime(new Promise<void>((ok) => { surfaceBack = ok; }), secs, () => new Stopped());
    surface.catch(() => {}); // whoever draws next is told
  };
  const cannot = (why: unknown) => {
    surface = Promise.reject(why);
    surface.catch(() => {});
    broken = why instanceof Error ? why : new Error(String(why));
    queueMicrotask(tell); // not before whoever made this stage has it in their hands
  };
  const fail = (e: unknown) => {
    const why = e instanceof Error ? e : new Error(String(e));
    if (preview) { broken = why; tell(); } else { playing = false; on.failed?.(why); }
  };
  const giveUp = () => { surface.catch((why) => { if (!gone && !painter) fail(why); }); };
  const start = () => {
    try {
      painter = new Painter(gl!, screen);
      const card = document.createElement('canvas');
      card.width = card.height = 4;
      const ctx = card.getContext('2d')!;
      ctx.fillStyle = '#1e252e'; // --an-empty, as wherever a picture is still to come
      ctx.fillRect(0, 0, 4, 4);
      dark = painter.take(card);
      letGo(card);
      surfaceBack?.();
      surfaceBack = null;
      surface = Promise.resolve(); // however long it was away: the one before may have been given up already
      broken = null;
    } catch (e) {
      painter = null;
      cannot(e);
    }
  };
  const onLost = (e: Event) => {
    e.preventDefault(); // or it would never come back
    if (gone) return;
    painter = null;
    skins.forget();
    for (const h of holdersOf(scene)) h.film?.reading.rest();
    waitForSurface(AWAY);
    giveUp();
  };
  const onBack = () => {
    if (gone) return;
    scene = null;
    start();
    // Everything that was on it has gone too. The pictures are still here, and only have to be handed over again.
    // A draw that was waiting goes on by itself once they are.
    if (wanted) begin(wanted).then(() => { if (!playing && !drawing) return draw(at); }).catch((e) => { if (!gone) fail(e); });
    else tell();
  };
  let surface: Promise<void> = Promise.resolve();
  if (!gl) cannot(new ReelError(NO_DRAWING));
  else {
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onBack);
    if (gl.isContextLost()) {
      waitForSurface(AWAY);
      giveUp();
      const last = givenBack.get(canvas);
      givenBack.delete(canvas);
      // Asked for until it comes: the loss itself is told of a moment later, and it can't be had back before that.
      const asking = setInterval(() => { if (gone || !gl.isContextLost()) clearInterval(asking); else last?.restoreContext(); }, 50);
    } else start();
  }

  /* ---- what the preview says ---- */

  function tell(): void {
    if (!on.standing || gone || (!wanted && !broken && !lastSaid)) return;
    const shots = wanted?.shots ?? [];
    const srcs = (of: ReadonlySet<string>, but?: ReadonlySet<string>) => new Set(shots.filter((s) => of.has(sourceOf(s)) && !but?.has(sourceOf(s))).map((s) => s.src));
    const missing = srcs(misses);
    const coming = srcs(pending, misses); // one that is only being asked for again is still missing
    const none = shots.length > 0 && shots.every((s) => misses.has(sourceOf(s)));
    const why = broken ?? (none ? new ReelError('None of the reel’s photos could be had. Check the connection.') : null);
    const flying = shots.some((s) => s.flight && pending.has(s.flight.video) && !misses.has(s.flight.video));
    const getting = !why && (coming.size > 0 || flying || late || (!!scene && !scene.lettered));
    const said = JSON.stringify([getting, [...coming], [...missing], why?.message]);
    if (said === lastSaid) return;
    lastSaid = said;
    on.standing({ getting, coming, missing, broken: why });
  }

  /** Something on the screen, or about to be, isn't as it was painted. */
  function changed(): void {
    shown = null;
    if (playing || gone) return;
    if (drawing) stale = true;
    else void draw(at).catch(() => {}); // what goes wrong with the drawing is told by `standing`
  }

  /** Asks again, after a while, for what couldn't be had. */
  function askLater(): void {
    if (!preview || gone || clock !== undefined) return;
    clock = setTimeout(askAgain, nextTry(tries) * 1000);
  }
  function askAgain(): void {
    clearTimeout(clock);
    clock = undefined;
    // While nobody is looking it waits until somebody is. With the graphics chip away, everything is asked for once it is back.
    if (gone || !scene || !painter || document.hidden || (!misses.size && scene.lettered)) return;
    tries++;
    askedAt = Date.now();
    const s = scene;
    s.plan.shots.forEach((shot, i) => {
      if (misses.has(sourceOf(shot))) void place(s, i, loads);
      if (shot.flight && misses.has(shot.flight.video)) void placeFlight(s, i, loads);
    });
    if (!s.lettered) void letters(s, loads);
  }
  /** Somebody is looking again, or the connection is back: a good moment, unless there has just been one. */
  const goodMoment = () => { if (!document.hidden && Date.now() - askedAt > 5000) askAgain(); };
  if (preview) {
    document.addEventListener('visibilitychange', goodMoment);
    window.addEventListener('online', goodMoment);
  }

  /* ---- what the plan needs ---- */

  type Parts = readonly [Box, Box] | null;
  /** The parts of its photo that the flights on either side of a shot show: with one flight, that one's all along. */
  function partsOf(plan: ReelPlan, i: number): Parts {
    const [first, last] = [plan.shots[i].flight?.toPart, plan.shots[i + 1]?.flight?.fromPart];
    return first || last ? [first ?? last!, last ?? first!] : null;
  }
  const skinKey = (s: Shot, pic: 'piece' | 'whole' | 'soft', parts: Parts = null) => (pic === 'piece' ? `${s.src} ${s.focus.join()} ${JSON.stringify(parts)}` : `${s.src} ${pic}`);

  function photo(shot: Shot, name: string): Promise<Blob> {
    return blobs.get(shot.src, async () => {
      const stop = new AbortController();
      fetches.set(shot.src, stop);
      try { return await fetching(() => fetchPicture(shot.src, name, stop.signal, misses.has(sourceOf(shot)))); } finally {
        if (fetches.get(shot.src) === stop) fetches.delete(shot.src);
      }
    });
  }

  function skin(shot: Shot, kind: 'piece' | 'whole' | 'soft', name: string, parts: Parts = null): Promise<Skin> {
    return skins.get(skinKey(shot, kind, parts), async () => {
      const blob = await photo(shot, name);
      const cut = await opening(() => withPicture(blob, name, (img, pic) => {
        if (kind === 'soft') return { canvas: softCopy(img, pic), piece: WHOLE, pic };
        if (kind === 'whole') {
          const fits = { w: screen.w, h: screen.h };
          const scale = Math.min(1, fits.w / pic.w, fits.h / pic.h);
          return { canvas: cutOut(img, pic, WHOLE, { w: Math.max(1, Math.round(pic.w * scale)), h: Math.max(1, Math.round(pic.h * scale)) }), piece: WHOLE, pic };
        }
        const { piece, size } = pieceNeeded(pic, screen, shot.focus, parts);
        return { canvas: cutOut(img, pic, piece, size), piece, pic };
      }));
      try {
        if (!painter) throw new Stopped();
        return { texture: painter.take(cut.canvas), piece: cut.piece, pic: cut.pic };
      } finally { letGo(cut.canvas); }
    });
  }

  async function prepare(plan: ReelPlan, i: number): Promise<View> {
    const shot = plan.shots[i];
    const line = timeline(plan)[i];
    const secs = line.gone - line.seen;
    const look = shot.look ?? plan.look;
    if (shot.video) {
      const name = `Shot ${i + 1}’s video`;
      const film = await films.get(shot.video, () => fetching(() => openFilm(shot.video!, name, misses.has(sourceOf(shot)))));
      const whole = shot.whole && !sameShape(film.size, screen);
      // The soft copy behind a moving picture stands still. It is made from the video's own still.
      const soft = whole ? await skin(shot, 'soft', `Shot ${i + 1}’s picture`) : null;
      const start = Math.min(shot.from ?? 0, latestStart(film.secs, secs));
      return {
        shot, look, way: drift(i, secs, whole ? 'whole' : 'video'), high: wordsGoHigh(shot, film.size, screen), skin: null, soft,
        film: moving(film, start, name), parts: null,
      };
    }
    const name = `Shot ${i + 1}’s photo`;
    const parts = partsOf(plan, i);
    if (parts) {
      const piece = await skin(shot, 'piece', name, parts);
      return {
        shot, look, skin: piece, soft: null, film: null, parts,
        // Always closer, gently: the flights go forward, and it comes out of one and into the next.
        way: drift(0, secs, 'video'), high: wordsGoHigh({ whole: false, focus: pointIn(shot.focus, parts[1]) }, sizeOf(piece.pic, parts[1]), screen),
      };
    }
    const soft = shot.whole ? await skin(shot, 'soft', name) : null;
    const whole = !!soft && !sameShape(soft.pic, screen);
    const piece = await skin(shot, whole ? 'whole' : 'piece', name);
    return { shot, look, way: drift(i, secs, whole ? 'whole' : null), high: wordsGoHigh(shot, piece.pic, screen), skin: piece, soft: whole ? soft : null, film: null, parts };
  }
  async function prepareFlight(plan: ReelPlan, i: number): Promise<Holder> {
    const { flight } = plan.shots[i];
    if (!flight) return { film: null };
    const name = `The flight to shot ${i + 1}`;
    return { film: moving(await films.get(flight.video, () => fetching(() => openFilm(flight.video, name, misses.has(flight.video)))), 0, name) };
  }
  const moving = (of: Film, start: number, name: string): Moving => ({ of, start, reading: new Reading(of, start, name), size: of.size, texture: null, shown: null });

  const sceneOf = (plan: ReelPlan): Scene => {
    const line = timeline(plan);
    return { plan, line, total: line.at(-1)!.gone, views: plan.shots.map(cardFor), flights: plan.shots.map(() => ({ film: null })), lettered: false, words: new Map() };
  };
  const lettersOf = (plan: ReelPlan) => lettersReady(JSON.stringify(plan.shots.map((s) => [s.words, s.small]).concat([[plan.title]])));

  /** Draws the words there are no drawings of yet. Where a shot's stand goes by its picture, so this follows each one that comes. */
  function write(s: Scene): void {
    if (!painter || !s.lettered) return;
    const used = new Set<string>();
    s.plan.shots.forEach((_, i) => {
      const said = frameAt(s.plan, (s.line[i].start + s.line[i].end) / 2).words;
      const w = said && { ...said, high: s.views[i].high };
      if (!w) return;
      const key = wordsKey(w);
      used.add(key);
      if (s.words.has(key)) return;
      const { canvas: drawn, box } = drawWords(w, screen);
      s.words.set(key, { texture: painter!.take(drawn), box });
      letGo(drawn);
    });
    for (const [key, w] of s.words) if (!used.has(key)) { painter.drop(w.texture); s.words.delete(key); }
  }

  /** Puts a scene on the screen in place of the one there, and lets go of what only that one used. */
  function install(s: Scene): void {
    const old = scene;
    // The same video goes on being read where it was. If it only starts elsewhere now, its last frame stands in until the new one is here.
    for (const h of holdersOf(s)) takeOver(h, old);
    write(s);
    scene = s;
    shown = null;
    for (const h of holdersOf(old)) restFilm(h);
    for (const w of old?.words.values() ?? []) painter?.drop(w.texture);
    const { shots } = s.plan;
    blobs.keepOnly(new Set(shots.map((x) => x.src)));
    films.keepOnly(new Set(shots.flatMap((x) => [x.video ?? [], x.flight?.video ?? []].flat())));
    skins.keepOnly(new Set(shots.flatMap((x, i) => (x.whole ? ['soft', 'whole', 'piece'] as const : ['piece'] as const).map((kind) => skinKey(x, kind, partsOf(s.plan, i))))));
    at = Math.min(at, s.total);
  }
  const holdersOf = (s: Scene | null): Holder[] => (s ? [...s.views, ...s.flights] : []);
  function takeOver(h: Holder, old: Scene | null): void {
    if (!h.film) return;
    const same = holdersOf(old).filter((o) => o.film?.of === h.film!.of);
    const from = same.find((o) => o.film!.start === h.film!.start);
    if (from) { h.film = from.film; from.film = null; } else if (same[0]) { h.film.texture = same[0].film!.texture; same[0].film!.texture = null; }
  }

  /** Has everything first, or says what it couldn't have. */
  async function bringAll(plan: ReelPlan, mine: number): Promise<void> {
    await surface;
    const s = sceneOf(plan);
    try {
      [s.views, s.flights] = await Promise.all([Promise.all(plan.shots.map((_, i) => prepare(plan, i))), Promise.all(plan.shots.map((_, i) => prepareFlight(plan, i))), lettersOf(plan)]);
    } catch (e) {
      if (!(e instanceof Stopped) || gone || mine !== loads) throw e;
      return bringAll(plan, mine); // it was taken away meanwhile
    }
    if (gone || mine !== loads) return;
    if (!painter) return bringAll(plan, mine); // and these pictures went with it
    s.lettered = true;
    install(s);
  }

  /** The preview's way: soon, with what there is by then. The rest finds its own place when it comes. */
  async function bringSoon(plan: ReelPlan, mine: number): Promise<void> {
    await surface;
    if (gone || mine !== loads || !painter) return; // taken away again: it is all asked for once more when it is back
    const s = sceneOf(plan);
    const worthIt = (key: string) => !misses.has(key) && !slow.has(key);
    const hoped = plan.shots.map((shot) => [worthIt(sourceOf(shot)), !!shot.flight && worthIt(shot.flight.video)]);
    const placed = plan.shots.map((_, i) => place(s, i, mine));
    const flown = plan.shots.map((_, i) => placeFlight(s, i, mine));
    const written = letters(s, mine);
    const all = Promise.all([...placed.filter((_, i) => hoped[i][0]), ...flown.filter((_, i) => hoped[i][1]), written]);
    await Promise.race(scene ? [all, after(PATIENCE)] : [all, Promise.all([placed[0], written, after(PATIENCE)]), after(FIRST)]);
    if (gone || mine !== loads || !painter) return;
    for (const key of pending) slow.add(key);
    install(s);
    tell();
  }

  /** Gets one shot of a scene, or the flight to one, and puts it in its place. Neither rejects. */
  const place = (s: Scene, i: number, mine: number) => put(s, sourceOf(s.plan.shots[i]), mine, () => prepare(s.plan, i), (view) => {
    restFilm(s.views[i]); // it may have been asked for twice
    s.views[i] = view;
  });
  const placeFlight = async (s: Scene, i: number, mine: number): Promise<void> => {
    const { flight } = s.plan.shots[i];
    if (flight) await put(s, flight.video, mine, () => prepareFlight(s.plan, i), (h) => { restFilm(s.flights[i]); s.flights[i] = h; });
  };
  async function put<T>(s: Scene, key: string, mine: number, get: () => Promise<T>, here: (it: T) => void): Promise<void> {
    try {
      const it = await get();
      if (gone || mine !== loads) return;
      here(it);
      misses.delete(key);
    } catch (e) {
      if (gone || mine !== loads || e instanceof Stopped) return;
      if (!misses.has(key)) console.warn('reel:', e);
      misses.add(key);
      askLater();
    }
    pending.delete(key);
    slow.delete(key);
    if (scene === s) { write(s); changed(); }
    tell();
  }
  async function letters(s: Scene, mine: number): Promise<void> {
    try { await lettersOf(s.plan); } catch { if (!gone && mine === loads) askLater(); return; }
    if (gone || mine !== loads) return;
    s.lettered = true;
    if (scene === s) { write(s); changed(); }
    tell();
  }

  function begin(plan: ReelPlan): Promise<void> {
    const mine = ++loads;
    wanted = plan;
    const keys = new Set(sourcesOf(plan));
    for (const known of [misses, slow]) for (const key of known) if (!keys.has(key)) known.delete(key);
    pending.clear();
    if (preview) for (const key of keys) pending.add(key);
    late = false;
    tries = 0;
    clearTimeout(clock);
    clock = undefined;
    askedAt = Date.now();
    const srcs = new Set(plan.shots.map((s) => s.src));
    for (const [src, stop] of fetches) {
      if (srcs.has(src)) continue;
      // Forgotten at once: it may be put back before the stopping has got through, and is then asked for anew.
      fetches.delete(src);
      blobs.drop((key) => key === src);
      skins.drop((key) => key.startsWith(`${src} `));
      stop.abort();
    }
    latest = (preview ? bringSoon : bringAll)(plan, mine);
    tell();
    return outcome(latest, mine);
  }
  const outcome = (work: Promise<void>, mine: number): Promise<void> => work.then(
    () => { if (!gone && mine !== loads) return latest!.catch(() => {}); },
    // An older one's trouble is nobody's business once a newer plan has been asked for.
    (e) => { if (gone) return; if (mine !== loads) return latest!.catch(() => {}); throw e; },
  );

  function load(plan: ReelPlan): Promise<void> {
    if (gone) return Promise.resolve();
    const text = JSON.stringify(plan);
    // The editor asks each time anything changes, and mostly that isn't the plan.
    if (preview && latest && text === wantedText) return outcome(latest, loads);
    wantedText = text;
    return begin(structuredClone(plan)); // the editor goes on changing its own
  }

  /* ---- one frame ---- */

  function restFilm({ film }: Holder): void {
    if (!film) return;
    film.reading.rest();
    if (film.texture) painter?.drop(film.texture);
    film.texture = film.shown = null;
  }

  type Shown = { canvas: HTMLCanvasElement | OffscreenCanvas } | null;
  /** Hands over a video's frame, unless it is the one that is there already. */
  function take(m: Moving, frame: Shown): void {
    if (!frame || m.shown === frame) return;
    m.texture = painter!.take(frame.canvas, m.texture);
    m.shown = frame;
  }

  /** How a shot lies on the screen at a moment. `frame` is a video's, when it is one. */
  function layer(v: View, m: Moment, frame: Shown): Layer {
    const close = closeAt(v.way, m.along);
    if (v.film ? !frame && !v.film.texture : !v.skin) return { picture: dark!, look: 'as-shot', view: WHOLE };
    if (v.film) take(v.film, frame);
    const picture = v.film ? v.film.texture! : v.skin!.texture;
    const pic = v.film?.size ?? v.skin!.pic;
    if (v.soft) {
      return {
        picture, look: v.look, view: WHOLE,
        // What lies behind goes the other way, which sets the picture a little in front of it.
        whole: { at: wholeAt(pic, screen, close, Math.max(...v.way)), soft: v.soft.texture, view: inView(v.soft.pic, screen, v.shot.focus, CLOSEST - (close - 1)) },
      };
    }
    return { picture, look: v.look, view: within(seen(pic, screen, v.shot.focus, close, v.parts, m.along), v.skin?.piece ?? WHOLE) };
  }

  /**
   * A moment of a flight. Its first frame lies exactly over the photo it leaves and its last over the
   * one it comes to, whatever shape the screen is: it is as close as they are, and keeps their own
   * points in view, going from the one to the other. Until its frames are here, one photo melts into the other.
   */
  function flying(s: Scene, f: Frame, frame: Shown): Pick<Painting, 'a' | 'b' | 'join' | 'mix'> {
    const [a, b, { film }] = [s.views[f.a.shot], s.views[f.b!.shot], s.flights[f.b!.shot]];
    if (film) take(film, frame);
    const [from, to] = [layer(a, f.a, null), layer(b, f.b!, null)];
    if (!film?.texture || !a.parts || !b.parts) return { a: from, b: to, join: 'melt', mix: f.mix };
    const { texture, size } = film;
    const along = smooth(f.mix);
    const [here, there] = [pointIn(a.shot.focus, a.parts[1]), pointIn(b.shot.focus, b.parts[0])];
    const view = inView(size, screen, [mixed(here[0], there[0], along), mixed(here[1], there[1], along)], mixed(closeAt(a.way, f.a.along), closeAt(b.way, f.b!.along), along));
    const flight = (look: View['look']): Layer => ({ picture: texture, look, view });
    const at = f.mix * FLY_SECS;
    if (at < FLY_SHARED) return { a: from, b: flight(a.look), join: 'loop', mix: at / FLY_SHARED };
    if (at > FLY_SECS - FLY_SHARED) return { a: flight(b.look), b: to, join: 'loop', mix: 1 - (FLY_SECS - at) / FLY_SHARED };
    // Between filters it goes from the one to the other all the way, and is wholly in each where it meets that photo.
    return a.look === b.look ? { a: flight(a.look) } : { a: flight(a.look), b: flight(b.look), join: 'loop', mix: (at - FLY_SHARED) / (FLY_SECS - 2 * FLY_SHARED) };
  }

  function paint(s: Scene, f: Frame, t: number, got: Shown[]): void {
    // There are only ever words while one shot is on the screen by itself, so they are that shot's.
    const w = f.words && s.words.get(wordsKey({ ...f.words, high: s.views[f.a.shot].high }));
    const words: Laid | null = w ? { texture: w.texture, at: w.box, shown: f.words!.alpha } : null;
    painter!.paint({
      ...(f.join === 'fly' ? flying(s, f, got[1]) : {
        a: layer(s.views[f.a.shot], f.a, got[0]),
        b: f.b && layer(s.views[f.b.shot], f.b, got[1]),
        join: f.join, mix: f.mix,
      }),
      words, grain: Math.floor(t * REEL_FPS + 1e-6) % GRAINS,
    });
  }

  /** Has the next shot's video begin to be read, and lets go of those not on the screen: a phone can only have a few open. */
  function tend(s: Scene, f: Frame): void {
    const next = ((f.b?.shot ?? f.a.shot) + 1) % s.views.length;
    const soon = !f.b || f.join === 'loop';
    s.views.forEach((v, i) => {
      const holders = [...(f.join === 'fly' && i === f.b!.shot ? [] : [s.flights[i]]), ...(i === f.a.shot || i === f.b?.shot ? [] : [v])];
      for (const h of holders) if (i !== next) restFilm(h); else if (soon) h.film?.reading.warm();
    });
  }

  /** What has to be read for a moment: the videos of the shots in it, or the flight between the two. */
  function readingsOf(s: Scene, f: Frame): ({ of: Holder; reading: Reading; secs: number } | null)[] {
    const read = (of: Holder, secs: number) => (of.film ? { of, reading: of.film.reading, secs } : null);
    if (f.join === 'fly') return [null, read(s.flights[f.b!.shot], f.mix * FLY_SECS)];
    return [f.a, f.b].map((m) => m && read(s.views[m.shot], m.secs));
  }

  /** A video stopped coming, a shot's or a flight's: the preview goes on without it, and asks for it again. */
  function lose(s: Scene, h: Holder, why: unknown): void {
    const [i, flown] = [s.views.findIndex((v) => v === h), s.flights.indexOf(h)];
    if (gone || s !== scene || (i < 0 && flown < 0) || why instanceof PutAway) return;
    console.warn('reel:', why);
    restFilm(h);
    const lost = i < 0 ? s.plan.shots[flown].flight!.video : sourceOf(s.plan.shots[i]);
    films.drop((key) => key === lost);
    if (i < 0) s.flights[flown] = { film: null }; else s.views[i] = cardFor(s.plan.shots[i]);
    misses.add(lost);
    askLater();
    write(s);
    changed();
    tell();
  }
  const setLate = (is: boolean) => { if (late !== is) { late = is; tell(); } };

  /** The videos' frames for a moment. The preview does without one that takes long, and is drawn once more when it is there. */
  async function framesOf(s: Scene, f: Frame, mine: number): Promise<(Awaited<ReturnType<Reading['at']>> | null)[]> {
    const readings = readingsOf(s, f);
    if (!preview) return Promise.all(readings.map((r) => r?.reading.at(r.secs) ?? null));
    const got: (Awaited<ReturnType<Reading['at']>> | null)[] = [null, null];
    const all = Promise.all(readings.map(async (r, i) => {
      if (r) await r.reading.at(r.secs).then((frame) => { got[i] = frame; }, (e) => lose(s, r.of, e));
    })).then(() => true);
    const here = await Promise.race([all, after(PATIENCE).then(() => false)]);
    if (mine === draws) setLate(!here);
    if (!here) void all.then(() => { if (!gone && s === scene && mine === draws && !playing) changed(); });
    return got;
  }

  function draw(t: number): Promise<void> {
    if (gone) return Promise.resolve();
    pause();
    at = t;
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
          got = await framesOf(s, f, mine);
        } catch (e) {
          // The plan changed under it, or the graphics chip was taken away, and its videos were put away.
          if (s !== scene || !painter || e instanceof PutAway) continue;
          throw e;
        }
        if (gone || mine !== draws) return;
        if (s !== scene || !painter) continue;
        paint(s, f, t, got);
        // Taken away in the middle of it: what was drawn is nothing. The browser says so a moment later, and then it is waited for.
        if (gl!.isContextLost()) { await new Promise((ok) => { setTimeout(ok, 20); }); continue; }
        tend(s, f);
        return;
      }
    });
    lane = work.catch(() => {}).then(() => {
      drawing--;
      if (stale && !drawing) { stale = false; changed(); }
    });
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
      const readings = readingsOf(s, f);
      const got = readings.map((r) => {
        if (!r) return null;
        try { return r.reading.soonest(r.secs); } catch (e) {
          if (!preview) throw e;
          lose(s, r.of, e);
          return null;
        }
      });
      // A video with nothing to show yet holds the reel where it is, but the preview not for long.
      if (readings.some((r, i) => r && !got[i])) {
        held ??= now;
        if (!preview || now - held < PATIENCE * 1000) return;
        setLate(true);
      } else { held = null; setLate(false); }
      const n = Math.floor(next * REEL_FPS + 1e-6);
      if (shown?.scene !== s || shown.n !== n) { paint(s, f, t, got); tend(s, f); shown = { scene: s, n }; }
      at = next;
      on.time?.(at);
    } catch (e) {
      pause();
      fail(e);
    }
  }

  function play(from?: number): void {
    if (gone) return;
    draws++; // one still waiting for its frame is no longer wanted
    if (from !== undefined) at = scene ? ((from % scene.total) + scene.total) % scene.total : Math.max(0, from);
    playing = true;
    before = shown = held = null;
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
    clearTimeout(clock);
    document.removeEventListener('visibilitychange', goodMoment);
    window.removeEventListener('online', goodMoment);
    for (const stop of fetches.values()) stop.abort();
    for (const h of holdersOf(scene)) restFilm(h);
    scene = latest = shown = wanted = null;
    const nothing: ReadonlySet<string> = new Set();
    blobs.keepOnly(nothing);
    films.keepOnly(nothing);
    skins.forget(); // they go with the graphics chip
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onBack);
    surfaceBack?.();
    painter = null;
    taken.delete(canvas);
    if (gl) giveBack(canvas, gl);
  }

  return { load, draw, play, pause, get playing() { return playing; }, get lost() { return !painter; }, dispose };
}
