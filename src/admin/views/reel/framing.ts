/**
 * Where a picture lies on the screen: how a shot moves, what part of a picture is in view, and how
 * a picture is shown whole. Sums only, so they can be tested without a screen (framing.test.ts).
 *
 * A `Box` is either in shares of the picture (0 to 1) or in the screen's own dots; each function says which.
 */

export interface Size { w: number; h: number }
export interface Box { x: number; y: number; w: number; h: number }

/** The closest any shot ever comes. Pictures are kept just big enough to be sharp at this. */
export const CLOSEST = 1.2;

const clamp = (n: number, least: number, most: number) => Math.min(most, Math.max(least, n));

/**
 * The slow movement of a shot, as how close it is when it is first and last seen. In, then out,
 * turn and turn about, and at about the same pace however long the shot is. A video moves by
 * itself and a picture shown whole has little room, so those move less.
 */
export function drift(nth: number, secs: number, gentle: 'video' | 'whole' | null = null): [number, number] {
  const far = Math.min(CLOSEST - 1, 0.05 + 0.055 * secs) * (gentle === 'whole' ? 0.35 : gentle === 'video' ? 0.5 : 1);
  return nth % 2 ? [1 + far, 1] : [1, 1 + far];
}

/** How close it is part of the way along. By equal shares and not equal steps, which looks steady to the eye. */
export const closeAt = ([from, to]: [number, number], along: number) => from * (to / from) ** along;

/**
 * The part of the picture that fills the screen, in shares of the picture. The point to keep in
 * view is put in the middle, as near as the picture's edges allow.
 */
export function inView(pic: Size, screen: Size, focus: readonly [number, number], close: number): Box {
  const scale = Math.max(screen.w / pic.w, screen.h / pic.h) * close;
  const w = Math.min(1, screen.w / scale / pic.w);
  const h = Math.min(1, screen.h / scale / pic.h);
  return { x: clamp(focus[0] - w / 2, 0, 1 - w), y: clamp(focus[1] - h / 2, 0, 1 - h), w, h };
}

/** Whether a picture is near enough the screen's shape that filling the screen shows all of it. */
export const sameShape = (pic: Size, screen: Size) => Math.abs(Math.log((pic.w / pic.h) / (screen.w / screen.h))) < 0.04;

/** How much of the screen a picture shown whole takes at its closest. A clear edge all round looks meant; a hair's breadth looks like a mistake. */
export const WHOLE_FILLS = 0.95;

/**
 * Where a picture shown whole lies, in the screen's dots: none of it is ever cut off. One with
 * room under it sits a little high, clear of the words.
 */
export function wholeAt(pic: Size, screen: Size, close: number, closest: number): Box {
  const scale = Math.min(screen.w / pic.w, screen.h / pic.h) * WHOLE_FILLS * (close / closest);
  const w = pic.w * scale;
  const h = pic.h * scale;
  const x = (screen.w - w) / 2;
  const room = screen.h - h;
  // Never nearer the top than the sides, so one that fills the height is in the middle and not against the top.
  const y = screen.h > screen.w ? Math.max(screen.h * 0.44 - h / 2, Math.min(room / 2, x)) : room / 2;
  return { x, y, w, h };
}

/**
 * How far down the screen the point to keep in view stands, 0 to 1, at the lowest it gets while the
 * shot moves: a shot that fills the screen when it is furthest off, and a whole picture at its closest.
 */
export function pointDown(shot: { focus: readonly [number, number]; whole: boolean }, pic: Size, screen: Size): number {
  if (shot.whole && !sameShape(pic, screen)) {
    const at = wholeAt(pic, screen, 1, 1);
    return (at.y + shot.focus[1] * at.h) / screen.h;
  }
  const seen = inView(pic, screen, shot.focus, 1);
  return (shot.focus[1] - seen.y) / seen.h;
}

/**
 * Whether a shot's words go to the top of the screen, because what should stay in view is low in it,
 * where they usually are. The line is just under the middle: a long title reaches nearly that far up.
 * The middle itself, which a shot has until somebody taps it, leaves them low.
 */
export const wordsGoHigh = (shot: { focus: readonly [number, number]; whole: boolean }, pic: Size, screen: Size) => pointDown(shot, pic, screen) > 0.51;

/** `part` of a picture as it is within `kept`, the piece of that picture there is. Both, and the answer, in shares. */
export const within = (part: Box, kept: Box): Box => ({
  x: (part.x - kept.x) / kept.w, y: (part.y - kept.y) / kept.h, w: part.w / kept.w, h: part.h / kept.h,
});

/** The other way about: `part` of a piece of a picture, as the part of the whole picture it is. */
export const out = (part: Box, piece: Box): Box => ({
  x: piece.x + part.x * piece.w, y: piece.y + part.y * piece.h, w: part.w * piece.w, h: part.h * piece.h,
});
/** Where a point of a picture is in a piece of it. One outside the piece is at its nearest edge. */
export const pointIn = (point: readonly [number, number], piece: Box): [number, number] => [
  clamp((point[0] - piece.x) / piece.w, 0, 1), clamp((point[1] - piece.y) / piece.h, 0, 1),
];
/** `t` of the way from one to the other, 0 to 1. */
export const mixed = (from: number, to: number, t: number) => from + (to - from) * t;
export const mixedBox = (from: Box, to: Box, t: number): Box => ({
  x: mixed(from.x, to.x, t), y: mixed(from.y, to.y, t), w: mixed(from.w, to.w, t), h: mixed(from.h, to.h, t),
});
/** The size of a piece of a picture, in the picture's own dots. */
export const sizeOf = (pic: Size, piece: Box): Size => ({ w: pic.w * piece.w, h: pic.h * piece.h });

/**
 * What the screen shows of a picture that fills it, `along` its shot. Beside a flight a shot keeps to
 * the part of its photo that the flight shows, and between two flights it goes from the one to the
 * other: it is the two views that are mixed, so what it shows on the way is never outside them both.
 */
export function seen(pic: Size, screen: Size, focus: readonly [number, number], close: number, parts: readonly [Box, Box] | null, along: number): Box {
  if (!parts) return inView(pic, screen, focus, close);
  const [from, to] = parts.map((p) => out(inView(sizeOf(pic, p), screen, pointIn(focus, p), close), p));
  return mixedBox(from, to, along);
}

/**
 * The piece of a picture a shot can ever show, in shares, and how many dots it needs. A phone hasn't
 * the memory for a dozen whole photographs, and what is never on the screen needn't be there.
 */
export function pieceNeeded(pic: Size, screen: Size, focus: readonly [number, number], parts: readonly [Box, Box] | null = null): { piece: Box; size: Size } {
  const views = [0, 1].map((along) => seen(pic, screen, focus, 1, parts, along));
  const [x, y] = [Math.min(...views.map((v) => v.x)), Math.min(...views.map((v) => v.y))];
  const piece = { x, y, w: Math.max(...views.map((v) => v.x + v.w)) - x, h: Math.max(...views.map((v) => v.y + v.h)) - y };
  return { piece, size: sizeFor({ w: piece.w * pic.w, h: piece.h * pic.h }, { w: screen.w * CLOSEST, h: screen.h * CLOSEST }) };
}

/** `size` brought down, never up, until it is no bigger than `most` needs. In whole dots. */
export function sizeFor(size: Size, most: Size): Size {
  const scale = Math.min(1, Math.max(most.w / size.w, most.h / size.h));
  return { w: Math.max(1, Math.round(size.w * scale)), h: Math.max(1, Math.round(size.h * scale)) };
}
