/**
 * Where the small copy of a photograph is, for choosing from (scripts/thumbs.ts makes them).
 * A photograph saved a moment ago has none until the site is built again: show it with
 * views/editor/Thumb.tsx, which falls back to the photograph itself.
 */

/** The shorter side of a small copy: a third of a phone's width, sharp on its screen. */
export const THUMB_SIDE = 280;

/** /photos/<trip>/<entry>/01-name.jpg → /thumbs/<trip>/<entry>/01-name.jpg.webp. Anything with no small copy is its own address. */
export const thumbOf = (src: string): string =>
  (/^\/photos\/(?!instagram\/|reels\/)/.test(src) ? `${src.replace('/photos/', '/thumbs/')}.webp` : src);
