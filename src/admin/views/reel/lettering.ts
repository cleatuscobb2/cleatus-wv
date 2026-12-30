/**
 * The words over the pictures: the trip's title, or a place with its small date.
 *
 * They are drawn once each on a small canvas of their own, with their shadow, and laid over the
 * film by the drawing (paint.ts). The letters are the site's own: Archivo, wide and heavy, and
 * JetBrains Mono for the date.
 */
import type { Words } from '../../reel.ts';
import { ReelError } from './errors.ts';
import type { Box, Size } from './framing.ts';

export interface Lines { size: number; lines: string[] }

/** Every way of putting words `from`… onto `left` lines, as the word each line ends before. */
function* breaks(words: number, left: number, from = 0): Generator<number[]> {
  if (left === 1) { yield [words]; return; }
  for (let end = from + 1; end <= words - left + 1; end++) for (const rest of breaks(words, left - 1, end)) yield [end, ...rest];
}

/**
 * Words set as large as `ideal` where there is room, on as few lines as keep them near it. The
 * lines come out about the same length, and break after a stop or a comma when it is nearly as good.
 * `measure` is how wide some words are in letters one dot high.
 */
export function setWords(text: string, room: { width: number; lines: number; ideal: number }, measure: (s: string) => number): Lines {
  const words = text.split(' ').filter(Boolean);
  let best: Lines = { size: 0, lines: [] };
  if (!words.length) return best;
  const widths = new Map<string, number>();
  const width = (s: string) => {
    if (!widths.has(s)) widths.set(s, measure(s));
    return widths.get(s)!;
  };
  for (let n = 1; n <= Math.min(room.lines, words.length); n++) {
    let least = Infinity;
    let chosen: string[] = [];
    let widest = 0;
    for (const ends of breaks(words.length, n)) {
      const lines = ends.map((end, i) => words.slice(i ? ends[i - 1] : 0, end).join(' '));
      const most = Math.max(...lines.map(width));
      const stops = lines.slice(0, -1).filter((l) => /[.,;:!?–—-]$/.test(l)).length;
      const cost = most * (1 - 0.08 * (stops / Math.max(1, n - 1)));
      if (cost < least) [least, chosen, widest] = [cost, lines, most];
    }
    const size = Math.min(room.ideal, Math.floor(room.width / widest));
    if (size > best.size) best = { size, lines: chosen };
    if (size >= room.ideal * 0.8) break;
  }
  return best;
}

/**
 * The sizes of the letters, and the room kept round them. The page has a Pause button at the bottom
 * right, about 100 by 44 of its own dots. On a phone that is a quarter of the width, so the words
 * stand above it. On the wide cut they stop short of it.
 *
 * `top` is for words that stand high. Some windows are too low for the whole film, and the page then
 * takes off mostly its top: up to 82 of the wide cut's dots, and about 134 of the tall one's on the
 * smallest phones (TripReel.astro).
 */
const EDGES = {
  wide: { left: 64, right: 224, top: 110, small: 24, title: { bottom: 64, ideal: 104, lines: 3 }, place: { bottom: 56, ideal: 64, lines: 2 } },
  tall: { left: 52, right: 52, top: 160, small: 27, title: { bottom: 156, ideal: 90, lines: 4 }, place: { bottom: 156, ideal: 72, lines: 3 } },
} as const;

export interface Row { text: string; size: number; small: boolean; x: number; /** The line the letters stand on. */ y: number }

/** What some words say, and whether they stand at the top of the screen and not near the foot of it. */
export type Placed = Pick<Words, 'text' | 'small' | 'big'> & { high: boolean };

/** Where each line of the words goes, in the screen's dots. */
export function rowsOf(words: Placed, screen: Size, measure: (s: string) => number): Row[] {
  const { left, right, top, small, title, place } = EDGES[screen.w > screen.h ? 'wide' : 'tall'];
  const set = words.big ? title : place;
  const { size, lines } = setWords(words.text.normalize('NFC'), { width: screen.w - left - right, lines: set.lines, ideal: set.ideal }, measure);
  const rows: Row[] = [];
  let y = screen.h - set.bottom;
  if (words.small) {
    rows.push({ text: words.small, size: small, small: true, x: left, y: y - small * 0.3 });
    y -= small * 1.82;
  }
  // From the last line up: letters stand about a sixth of their height above the foot of their line.
  [...lines].reverse().forEach((text, i) => rows.unshift({ text, size, small: false, x: left, y: y - size * 0.16 - i * size * 0.99 }));
  if (!words.high || !rows.length) return rows;
  // The same block, moved up until its capitals, seven tenths as high as the letters' size, start at `top`.
  const up = rows[0].y - rows[0].size * 0.7 - top;
  return rows.map((r) => ({ ...r, y: r.y - up }));
}

/* ---- on a real page ------------------------------------------------------------------------ */

/** Each set of letters, once it has been asked for. */
const sets = new Map<string, Promise<unknown>>();

// Under names of their own: the page's own rules for these fonts let another font stand in while they load.
const letters = (name: string, url: string, unicodeRange?: string) => new FontFace(name, `url(${url})`, {
  ...(name === 'Reel Archivo' ? { weight: '100 900', stretch: '62% 125%' } : { weight: '100 800' }), ...(unicodeRange ? { unicodeRange } : {}),
});

/** The letters each set has besides the plain ones, as the makers of the fonts divide them (their own wdth.css). */
const FURTHER = 'U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C0, U+2C60-2C7F, U+A720-A7FF';
const VIETNAMESE = 'U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB';

const SETS: Record<string, () => Promise<FontFace[]>> = {
  plain: async () => [letters('Reel Archivo', '/fonts/archivo-variable.woff2'), letters('Reel Mono', '/fonts/jetbrains-mono-variable.woff2')],
  // The site's own files stop at the letters of English and its neighbours. A trip has a Phở in it, or a Łódź.
  more: async () => {
    const [wide, wideViet, mono, monoViet] = (await Promise.all([
      import('@fontsource-variable/archivo/files/archivo-latin-ext-wdth-normal.woff2?url'),
      import('@fontsource-variable/archivo/files/archivo-vietnamese-wdth-normal.woff2?url'),
      import('@fontsource-variable/jetbrains-mono/files/jetbrains-mono-latin-ext-wght-normal.woff2?url'),
      import('@fontsource-variable/jetbrains-mono/files/jetbrains-mono-vietnamese-wght-normal.woff2?url'),
    ])).map((m) => (m as { default: string }).default);
    return [
      letters('Reel Archivo', wide, FURTHER), letters('Reel Archivo', wideViet, VIETNAMESE),
      letters('Reel Mono', mono, FURTHER), letters('Reel Mono', monoViet, VIETNAMESE),
    ];
  },
};

/** Whether some words need letters that the site's own font files haven't got. */
export const needsMore = (text: string) => /[\u0100-\u02ff\u0300-\u036f\u1d00-\u1eff\u20a0-\u20ab\u20ad-\u20c0]/.test(text);

/** Fetches the letters `text` needs, once for the page. A reel is kept for good, so it is never made with some other font. */
export async function lettersReady(text: string): Promise<void> {
  await Promise.all(['plain', ...(needsMore(text) ? ['more'] : [])].map((set) => {
    if (!sets.has(set)) {
      sets.set(set, SETS[set]().then((all) => Promise.all(all.map(async (f) => { await f.load(); document.fonts.add(f); }))).catch(() => {
        sets.delete(set);
        throw new ReelError('The letters for the words couldn’t be fetched. Check the connection and try again.');
      }));
    }
    return sets.get(set);
  }));
}

const fontOf = (size: number, small: boolean) => (small ? `500 ${size}px "Reel Mono", monospace` : `800 expanded ${size}px "Reel Archivo", sans-serif`);
/** Sets the letters to draw with. What an older phone can't do to letters on a canvas it leaves out: the wide shape, or the space between them. */
function setLetters(ctx: CanvasRenderingContext2D, size: number, small: boolean): void {
  ctx.font = fontOf(size, small);
  if (!ctx.font.includes('Reel')) ctx.font = fontOf(size, small).replace('expanded ', ''); // one it can't read is passed over, and the last one stays
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${(small ? 0.02 : -0.01) * size}px`;
}

/** The words with their shadow, on a canvas just deep enough for them, and where on the screen that goes. */
export function drawWords(words: Placed, screen: Size): { canvas: HTMLCanvasElement; box: Box } {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ReelError('This browser is short of memory. Close other tabs and try again.');
  const rows = rowsOf(words, screen, (s) => {
    setLetters(ctx, 100, false);
    return ctx.measureText(s).width / 100;
  });
  const shade = 64;
  const top = Math.max(0, Math.floor(Math.min(...rows.map((r) => r.y - r.size)) - shade));
  const foot = Math.min(screen.h, Math.ceil(Math.max(...rows.map((r) => r.y + r.size * 0.3)) + shade));
  canvas.width = screen.w;
  canvas.height = foot - top;
  const each = (which = rows) => {
    for (const r of which) {
      setLetters(ctx, r.size, r.small);
      ctx.fillText(r.text, r.x, r.y - top);
    }
  };
  // The shadow by itself first, twice: a wide soft one, and a close one that keeps the edges clear
  // over a bright sky. The thin small letters cast too little to be read by, and get two more.
  // The letters that cast it are drawn out of sight, or they would come out thicker.
  ctx.fillStyle = '#fff';
  const away = screen.w * 2;
  const small = rows.filter((r) => r.small);
  for (const [blur, dark, which] of [[34, 0.6, rows], [34, 0.45, rows], [7, 0.4, rows], [16, 0.9, small], [6, 0.7, small]] as const) {
    ctx.save();
    ctx.translate(-away, 0);
    ctx.shadowOffsetX = away;
    ctx.shadowBlur = blur;
    ctx.shadowColor = `rgba(0, 0, 0, ${dark})`;
    each([...which]);
    ctx.restore();
  }
  each();
  return { canvas, box: { x: 0, y: top, w: canvas.width, h: canvas.height } };
}
