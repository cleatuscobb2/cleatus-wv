/**
 * A trip's reel: the short moving opener on its page (docs/superpowers/specs/2026-12-30-trip-reel-design.md).
 *
 * What a reel is made of, what a plan has to be, and what is on the screen at any moment of it.
 * Pure, and shared: the editor plans with it, the drawing (views/reel/stage.ts) follows
 * `frameAt`, and the server checks a save with `readPlan`.
 */

/** One look over the whole reel, or over one shot. */
export const LOOKS = [
  { value: 'as-shot', label: 'As shot' }, { value: 'warm-film', label: 'Warm film' }, { value: 'faded-print', label: 'Faded print' },
  { value: 'neon-night', label: 'Neon night' }, { value: 'mountain-air', label: 'Mountain air' }, { value: 'camcorder', label: 'Camcorder' },
  { value: 'black-and-white', label: 'Black & white' },
] as const;
export type Look = (typeof LOOKS)[number]['value'];

/** How a shot comes in. */
export const JOINS = [
  { value: 'cut', label: 'Cut' }, { value: 'whip', label: 'Whip' }, { value: 'zoom', label: 'Zoom through' }, { value: 'melt', label: 'Melt' }, { value: 'fly', label: 'Fly' },
] as const;
export type Join = (typeof JOINS)[number]['value'];

/** A part of a picture, in shares of it. */
export interface Part { x: number; y: number; w: number; h: number }

/**
 * A flight from one of the trip's photographs to another: a short clip that an AI made from the
 * two of them, which starts on the first and ends on the second. What lies between them was never
 * there, and the trip's page says so. How one is made, and what it costs, is in scripts/flight/README.md.
 */
export interface Flight {
  /** As the site serves it: /video/flights/<trip>/NN.mp4. It lasts FLY_SECS. */
  video: string;
  /** The two photographs, and the part of each that is in the clip's first frame and in its last. */
  from: string;
  fromPart: Part;
  to: string;
  toPart: Part;
}

export interface Shot {
  /** The photograph, as the site serves it, or a video's still. */
  src: string;
  /** The video, when the shot is a moving one, and the second of it that the shot starts from. */
  video?: string;
  from?: number;
  /** How long it is on the screen by itself. The joins either side are extra. */
  secs: number;
  /** The point to keep in view, across and down, 0 to 1. */
  focus: [number, number];
  /** Show the whole picture, on a soft copy of itself, where its shape isn't the screen's. */
  whole: boolean;
  /** Where it is, and when: over the picture. Either may be empty. */
  words: string;
  small: string;
  /** Its own look, instead of the reel's. */
  look?: Look;
  /** How it comes in after the one before. The first shot's is not used: the reel comes round to it with a fade. */
  join: Join;
  /** The flight it comes in with, when that is how. */
  flight?: Flight;
}

/** What a person decides about a reel. */
export interface ReelPlan {
  /** In large words over the first shot and the last. Empty for none. */
  title: string;
  look: Look;
  shots: Shot[];
}

/** The two shapes one plan is made in. */
export const SHAPES = { tall: { w: 816, h: 1088 }, wide: { w: 1280, h: 720 } } as const;
export type Shape = keyof typeof SHAPES;

/** One finished cut, as the site serves it: /video/reels/<trip>/NN-tall.mp4 and its still, /photos/reels/<trip>/NN-tall.jpg. */
export interface ReelFile { src: string; still: string; w: number; h: number; secs: number; bytes: number; parts: number }

/** A reel as its file keeps it: src/content/reels/<trip>.json. */
export interface Reel extends ReelPlan { tall: ReelFile; wide: ReelFile }

/** A photo or video of the trip that a shot can be made from. */
export interface ReelMedia {
  /** The photograph, or the video's still. */
  src: string;
  video?: string;
  /** The entry's slug, or `pictures` or `instagram` for one that is in none. */
  from: string;
  /** The entry's title, the picture's, or "Instagram". */
  title: string;
  /** Its day, YYYY-MM-DD, and the place's name when it has one. Never a position. */
  day: string;
  place: string;
}

export const LIMITS = { shots: { min: 3, max: 14 }, secs: { min: 0.6, max: 6 }, total: 40, title: 60, words: 32, small: 24 } as const;
export const REEL_FPS = 30;
/** How long a join takes, and the fade that brings the reel round to its start. */
export const JOIN_SECS = 13 / 30;
export const LOOP_SECS = 8 / 30;
/** How long a flight takes, and how long at each end of it the photograph there and the flight are both seen. */
export const FLY_SECS = 3;
export const FLY_SHARED = 0.25;

/* ---- what is on the screen when ---------------------------------------------------------- */

export interface Moment {
  shot: number;
  /** Seconds since the shot was first seen, joins and all, and that as a share of the whole time it is seen (0 to 1). */
  secs: number;
  along: number;
}
export interface Words { text: string; small: string; /** The trip's title, large. */ big: boolean; /** 0 to 1. */ alpha: number }
export interface Frame {
  a: Moment;
  /** The shot coming in, during a join. */
  b: Moment | null;
  join: Join | 'loop' | null;
  /** How far through the join it is, 0 to 1. A flight is mostly by itself: `a` and `b` are the photographs it left and is on its way to. */
  mix: number;
  words: Words | null;
}

const joinSecs = (shot: Shot) => (shot.join === 'cut' ? 0 : shot.join === 'fly' ? FLY_SECS : JOIN_SECS);
/** How much of its join a shot is seen in, and so is the one before. */
const sharedSecs = (shot: Shot) => (shot.join === 'fly' ? FLY_SHARED : joinSecs(shot));

/** When each shot is on the screen by itself, and when it is first and last seen. */
export function timeline(plan: ReelPlan): { start: number; end: number; seen: number; gone: number }[] {
  let at = 0;
  return plan.shots.map((shot, i) => {
    const seen = i ? at + (joinSecs(shot) - sharedSecs(shot)) : 0;
    const start = i ? at + joinSecs(shot) : 0;
    const end = start + shot.secs;
    const next = plan.shots[i + 1];
    at = end;
    return { start, end, seen, gone: end + (next ? sharedSecs(next) : LOOP_SECS) };
  });
}

/**
 * The latest second of a video `length` long that a shot seen for `seen` can start from. Later than
 * that and it would stand still at its end. The plan keeps the start that was chosen, so a shot made
 * longer and then shorter again is back where it was; whatever draws it, or shows it, holds to this.
 */
export const latestStart = (length: number, seen: number) => Math.max(0, Math.floor((length - seen) * 10 + 1e-6) / 10);

/** The length of the whole reel, with the fade that brings it round. */
export const reelSecs = (plan: ReelPlan) => timeline(plan).at(-1)?.gone ?? 0;

const clamp = (n: number) => Math.min(1, Math.max(0, n));
export const smooth = (n: number) => { const t = clamp(n); return t * t * (3 - 2 * t); };

/** What to draw at `t` seconds. A time past the end is the start of the next time round. */
export function frameAt(plan: ReelPlan, t: number): Frame {
  const line = timeline(plan);
  const total = line.at(-1)!.gone;
  const now = ((t % total) + total) % total;
  const moment = (shot: number, secs: number): Moment => ({ shot, secs, along: clamp(secs / (line[shot].gone - line[shot].seen)) });
  // The shot whose own time it is, or whose end the join after it follows.
  let i = line.findIndex((s, n) => now < (line[n + 1]?.start ?? s.gone) - 1e-9);
  if (i < 0) i = line.length - 1;
  const { start, end, seen, gone } = line[i];
  const a = moment(i, now - seen);

  if (now >= end) {
    const last = i === line.length - 1;
    const mix = (now - end) / ((last ? gone : line[i + 1].start) - end);
    // Coming round, the first shot stands at its first frame, which is where the next time starts.
    return { a, b: last ? moment(0, 0) : moment(i + 1, Math.max(0, now - line[i + 1].seen)), join: last ? 'loop' : plan.shots[i + 1].join, mix, words: null };
  }
  const shot = plan.shots[i];
  const big = !!plan.title && (i === 0 || i === line.length - 1);
  const text = big ? plan.title : shot.words;
  const small = big ? '' : shot.small;
  const alpha = smooth((now - start) / 0.27) * smooth((end - now) / 0.2);
  return { a, b: null, join: null, mix: 0, words: text || small ? { text, small, big, alpha } : null };
}

/**
 * The flight that can bring a shot in after the one before it, when there is one. It starts and ends
 * on a photograph as it fills the screen, so neither can be a video, or shown whole.
 */
export const flightInto = (before: Shot | undefined, shot: Shot, flights: readonly Flight[]): Flight | undefined =>
  (before && ![before, shot].some((s) => s.video || s.whole) ? flights.find((f) => f.from === before.src && f.to === shot.src) : undefined);

/* ---- what a plan has to be ---------------------------------------------------------------- */

const isLook = (v: unknown): v is Look => LOOKS.some((l) => l.value === v);
const isJoin = (v: unknown): v is Join => JOINS.some((j) => j.value === v);
const round = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

function words(v: unknown, most: number, what: string): string {
  const text = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  if (text.length > most) throw new Error(`${what} is too long (at most ${most} letters)`);
  if (/[\u0000-\u001f\u007f<>]/.test(text)) throw new Error(`${what} has a character in it that can’t be used`);
  return text;
}

/**
 * A plan from what a page sent, with nothing else that came along with it, or an Error with words
 * fit to show. `media` is what the trip has, and `flights` those between two of its photographs: a
 * shot of anything else is refused, and which flight it comes in with is looked up, not read.
 */
export function readPlan(raw: unknown, media: readonly Pick<ReelMedia, 'src' | 'video'>[], flights: readonly Flight[] = []): ReelPlan {
  const p = (raw ?? {}) as Record<string, unknown>;
  if (!isLook(p.look)) throw new Error('that filter isn’t one of the site’s');
  const shots = Array.isArray(p.shots) ? p.shots : [];
  if (shots.length < LIMITS.shots.min) throw new Error(`a reel needs at least ${LIMITS.shots.min} shots`);
  if (shots.length > LIMITS.shots.max) throw new Error(`a reel takes at most ${LIMITS.shots.max} shots`);
  const plan: ReelPlan = {
    title: words(p.title, LIMITS.title, 'The title'),
    look: p.look,
    shots: shots.map((one, i) => {
      const s = (one ?? {}) as Record<string, unknown>;
      const nth = `Shot ${i + 1}`;
      const video = s.video == null ? undefined : String(s.video);
      if (!media.some((m) => m.src === s.src && (video === undefined || m.video === video))) throw new Error(`${nth} isn’t one of this trip’s photos or videos`);
      const secs = Number(s.secs);
      if (!(secs >= LIMITS.secs.min && secs <= LIMITS.secs.max)) throw new Error(`${nth} has to last between ${LIMITS.secs.min} and ${LIMITS.secs.max} seconds`);
      const focus = Array.isArray(s.focus) ? s.focus.map(Number) : [];
      if (focus.length !== 2 || !focus.every((n) => n >= 0 && n <= 1)) throw new Error(`${nth} has no point to keep in view`);
      const from = Number(s.from ?? 0);
      if (video !== undefined && !(from >= 0 && from <= 600)) throw new Error(`${nth} starts outside its video`);
      if (!isJoin(s.join)) throw new Error(`${nth} comes in some way the site doesn’t know`);
      if (s.look != null && !isLook(s.look)) throw new Error(`${nth} has a filter that isn’t one of the site’s`);
      return {
        src: String(s.src),
        ...(video === undefined ? {} : { video, from: round(from, 2) }),
        secs: round(secs, 2),
        focus: [round(focus[0], 3), round(focus[1], 3)],
        whole: s.whole === true,
        words: words(s.words, LIMITS.words, `${nth}’s place`),
        small: words(s.small, LIMITS.small, `${nth}’s date`),
        ...(s.look == null ? {} : { look: s.look as Look }),
        join: s.join,
      };
    }),
  };
  plan.shots.forEach((s, i) => {
    if (s.join !== 'fly') return;
    const flight = flightInto(plan.shots[i - 1], s, flights);
    if (!flight) throw new Error(`Shot ${i + 1} has no flight to it from the shot before`);
    s.flight = flight;
  });
  if (reelSecs(plan) > LIMITS.total) throw new Error(`the reel is ${Math.round(reelSecs(plan))} seconds long, and ${LIMITS.total} is the most`);
  return plan;
}
