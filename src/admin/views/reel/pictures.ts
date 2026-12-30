/** A shot's photograph: fetched, cut to the piece the shot shows, and, for one shown whole, its soft copy. */
import { ReelError, inTime } from './errors.ts';
import { sizeFor, type Box, type Size } from './framing.ts';

const SHORT_OF_MEMORY = 'This browser is short of memory. Close other tabs and try again.';

/** Lets `most` pieces of work go on at once. The others wait their turn, in the order they were asked for. */
export function gate(most: number): <T>(work: () => Promise<T>) => Promise<T> {
  let free = most;
  const line: (() => void)[] = [];
  return async (work) => {
    if (free) free--; else await new Promise<void>((ok) => { line.push(ok); });
    try { return await work(); } finally {
      const next = line.shift();
      if (next) next(); else free++;
    }
  };
}

/**
 * How many seconds the preview waits before it asks again for what it couldn't have, after so many
 * tries. A photo added a moment ago is on the site once the site has rebuilt, which takes minutes.
 */
export const nextTry = (tries: number) => Math.min(60, 10 * 2 ** Math.max(0, tries));

/**
 * Fetches a photograph as it is stored. `name` is what to call it if it can't be had ("Shot 3’s photo").
 * `again` is for one that couldn't be had before: the browser is not to answer from memory.
 */
export async function fetchPicture(src: string, name: string, signal?: AbortSignal, again = false): Promise<Blob> {
  const lost = () => new ReelError(`${name} couldn’t be fetched. Check the connection and try again.`);
  if (signal?.aborted) throw lost();
  const stop = new AbortController();
  const onStop = () => stop.abort();
  signal?.addEventListener('abort', onStop, { once: true });
  try {
    return await inTime((async () => {
      const got = await fetch(src, { signal: stop.signal, ...(again ? { cache: 'no-cache' } : {}) }).catch(() => { throw lost(); });
      if (got.status === 404) throw new ReelError(`${name} isn’t on the site. One added just now is there in a few minutes. If it wasn’t, swap it for another.`);
      if (!got.ok) throw lost();
      return got.blob().catch(() => { throw lost(); });
    })(), 45, lost);
  } finally {
    stop.abort(); // a fetch that ran out of time is let go of; one that is done doesn't mind
    signal?.removeEventListener('abort', onStop);
  }
}

/** Opens a photograph for as long as `use` takes. The whole of it is in memory meanwhile, so it is let go of at once. */
export async function withPicture<T>(blob: Blob, name: string, use: (img: HTMLImageElement, size: Size) => T): Promise<T> {
  const url = URL.createObjectURL(blob);
  const img = new Image();
  try {
    img.src = url;
    await inTime(img.decode(), 30, () => new Error('slow')).catch(() => { throw new ReelError(`${name} isn’t a picture this browser can open. Swap it for another.`); });
    return use(img, { w: img.naturalWidth, h: img.naturalHeight });
  } finally {
    URL.revokeObjectURL(url);
    img.removeAttribute('src');
  }
}

/** `piece` of a picture (in shares of it) at `size`, on a canvas of its own. */
export function cutOut(img: CanvasImageSource, whole: Size, piece: Box, size: Size): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new ReelError(SHORT_OF_MEMORY);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, piece.x * whole.w, piece.y * whole.h, piece.w * whole.w, piece.h * whole.h, 0, 0, size.w, size.h);
  return canvas;
}

/** A small, very soft copy. It is made here and not with the canvas's own blur, which iPhones didn't have for years. */
export function softCopy(img: CanvasImageSource, whole: Size): HTMLCanvasElement {
  const size = sizeFor(whole, { w: 96, h: 96 });
  const canvas = cutOut(img, whole, { x: 0, y: 0, w: 1, h: 1 }, size);
  const ctx = canvas.getContext('2d')!;
  const dots = ctx.getImageData(0, 0, size.w, size.h);
  soften(dots.data, size, 4);
  ctx.putImageData(dots, 0, 0);
  return canvas;
}

/** Softens red, green and blue in place: three plain averages, across and down, which together come out smooth. */
export function soften(dots: Uint8ClampedArray, { w, h }: Size, reach: number): void {
  const pass = (count: number, step: number, lines: number, next: number) => {
    const line = new Float32Array(count);
    for (let l = 0; l < lines; l++) for (let c = 0; c < 3; c++) {
      const at = l * next + c;
      for (let i = 0; i < count; i++) line[i] = dots[at + i * step];
      for (let i = 0; i < count; i++) {
        let sum = 0;
        for (let k = -reach; k <= reach; k++) sum += line[Math.min(count - 1, Math.max(0, i + k))];
        dots[at + i * step] = sum / (reach * 2 + 1);
      }
    }
  };
  for (let n = 0; n < 3; n++) { pass(w, 4, h, w * 4); pass(h, w * 4, w, 4); }
}

/** Gives a canvas's memory back now. Safari otherwise keeps it until it gets round to it, and a phone runs out. */
export function letGo(canvas: HTMLCanvasElement | OffscreenCanvas): void {
  canvas.width = 0;
  canvas.height = 0;
}
