/**
 * What a stage has just drawn, copied out as plain pixels.
 *
 * An encoder can be handed the canvas itself, and that is how it is usually done. But both then share
 * one piece of the graphics card's memory, and when the card is busy the encoder can read it before it
 * is all there: in Chrome on a laptop, about half the reels made under load had a frame or two with black
 * squares in them. Pixels that have been copied out are whole, and copying them takes no longer.
 */
export interface Copied {
  /** Red, green, blue and an unused fourth, from the top row down. Used again for the next frame. */
  pixels: Uint8Array<ArrayBuffer>;
  /** False when the browser took the drawing away before it could be copied, so it has to be drawn again. */
  copy(): boolean;
}

export function copierOf(canvas: HTMLCanvasElement): Copied | null {
  const gl = canvas.getContext('webgl2'); // the stage's own: a canvas only ever has the one
  if (!gl) return null;
  const { width: w, height: h } = canvas;
  const pixels = new Uint8Array(w * h * 4);
  return {
    pixels,
    copy() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      if (gl.isContextLost()) return false;
      topDown(pixels, w * 4);
      return true;
    },
  };
}

/** The graphics card counts its rows from the bottom, and everything else from the top. */
export function topDown(pixels: Uint8Array, row: number): void {
  const held = new Uint8Array(row);
  for (let a = 0, b = pixels.length - row; a < b; a += row, b -= row) {
    held.set(pixels.subarray(a, a + row));
    pixels.copyWithin(a, b, b + row);
    pixels.set(held, b);
  }
}

/** The pixels as a photograph. */
export async function asPhoto(pixels: Uint8Array<ArrayBuffer>, w: number, h: number): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), w, h), 0, 0);
  const photo = await new Promise<Blob | null>((ok) => { canvas.toBlob(ok, 'image/jpeg', 0.86); });
  canvas.width = canvas.height = 0; // a phone keeps the memory of a canvas for a good while otherwise
  return photo;
}
