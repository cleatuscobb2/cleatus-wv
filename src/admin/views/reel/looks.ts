/** Small samples of the filters, for choosing one: a picture as each would have it. */
import type { Look } from '../../reel.ts';
import { ReelError } from './errors.ts';
import { inView, sizeFor } from './framing.ts';
import { NO_DRAWING, Painter } from './paint.ts';
import { cutOut, fetchPicture, letGo, withPicture } from './pictures.ts';

/** A browser allows a page only a few drawings by the graphics chip, so the samples share one, on a canvas nobody sees. */
let shared: { canvas: HTMLCanvasElement; gl: WebGL2RenderingContext; painter: Painter } | null = null;
let lane: Promise<unknown> = Promise.resolve();
let idle: ReturnType<typeof setTimeout> | undefined;
/** The last picture: the filters are all shown on the same one. */
let picture: { src: string; blob: Promise<Blob> } | null = null;

function bench(w: number, h: number): NonNullable<typeof shared> {
  if (shared?.gl.isContextLost()) shared = null;
  if (!shared) {
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true });
    if (!gl) throw new ReelError(NO_DRAWING);
    shared = { canvas, gl, painter: new Painter(gl, { w, h }) };
  }
  shared.canvas.width = w;
  shared.canvas.height = h;
  shared.painter.resize({ w, h });
  return shared;
}

function putAway(): void {
  shared?.gl.getExtension('WEBGL_lose_context')?.loseContext();
  if (shared) letGo(shared.canvas);
  shared = picture = null;
}

/** Draws the picture at `src` on `canvas`, filling it as it is (its `width` and `height`), as `look` would have it. */
export function drawLook(canvas: HTMLCanvasElement, src: string, look: Look): Promise<void> {
  const work = lane.then(async () => {
    clearTimeout(idle);
    try {
      if (picture?.src !== src) picture = { src, blob: fetchPicture(src, 'The picture') };
      const blob = await picture.blob.catch((e) => { picture = null; throw e; });
      const size = { w: canvas.width, h: canvas.height };
      const cut = await withPicture(blob, 'The picture', (img, pic) => {
        const piece = inView(pic, size, [0.5, 0.5], 1);
        return cutOut(img, pic, piece, sizeFor({ w: piece.w * pic.w, h: piece.h * pic.h }, size));
      });
      const { canvas: hidden, painter } = bench(size.w, size.h);
      const texture = painter.take(cut);
      letGo(cut);
      painter.paint({ a: { picture: texture, view: { x: 0, y: 0, w: 1, h: 1 }, look } });
      painter.drop(texture);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new ReelError(NO_DRAWING);
      ctx.drawImage(hidden, 0, 0);
    } finally {
      idle = setTimeout(putAway, 10_000);
    }
  });
  lane = work.catch(() => {});
  return work;
}
