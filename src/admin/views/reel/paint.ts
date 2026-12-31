/**
 * The drawing itself, with the graphics chip (WebGL2): one frame from its two shots, their join,
 * the filter and the words. It knows nothing of time or of where pictures come from (stage.ts does).
 */
import type { Join, Look } from '../../reel.ts';
import { ReelError } from './errors.ts';
import type { Box, Size } from './framing.ts';
import { COVER, FINISH, FINISHED, JOINED, JOIN_NUMBER, LOOK_NUMBER, SHOT, between } from './shaders.ts';

export const NO_DRAWING = 'This browser can’t draw a reel. Bring it up to date, or use the laptop.';

/** One shot as it is at one moment. */
export interface Layer {
  picture: WebGLTexture;
  /** The part of `picture` that fills the screen, in shares. */
  view: Box;
  /** The whole picture instead, there on the screen (in dots), over `view` of a soft copy of it. */
  whole?: { at: Box; soft: WebGLTexture; view: Box };
  look: Look;
}
export interface Laid { texture: WebGLTexture; at: Box; shown: number }
export interface Painting {
  a: Layer;
  b?: Layer | null;
  /** A flight is painted as what it is made of: a picture by itself, or two in a plain fade (stage.ts). */
  join?: Exclude<Join, 'fly'> | 'loop' | null;
  mix?: number;
  words?: Laid | null;
  /** Which of the grain's few patterns. */
  grain?: number;
}

interface Program { program: WebGLProgram; at(name: string): WebGLUniformLocation | null }
interface Target { texture: WebGLTexture; buffer: WebGLFramebuffer }

export class Painter {
  readonly gl: WebGL2RenderingContext;
  private size: Size = { w: 0, h: 0 };
  private targets: Target[] = [];
  private shot: Program;
  private joined: Program;
  private finished: Program;
  private grains: WebGLTexture;

  constructor(gl: WebGL2RenderingContext, size: Size) {
    this.gl = gl;
    [this.shot, this.joined, this.finished] = [SHOT, JOINED, FINISHED].map((code) => program(gl, code));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.grains = this.texture();
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 256, 256, 0, gl.RED, gl.UNSIGNED_BYTE, grainPattern());
    this.resize(size);
  }

  /** A texture of its own, bound and ready to be filled. */
  private texture(small: number = this.gl.LINEAR): WebGLTexture {
    const { gl } = this;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, small);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  resize(size: Size): void {
    if (size.w === this.size.w && size.h === this.size.h) return;
    const { gl } = this;
    this.size = { ...size };
    this.dropTargets();
    // A, B, and the two joined. A and B also keep smaller and smaller copies, which the joins blur with.
    this.targets = [0, 1, 2].map((i) => {
      const texture = this.texture(i < 2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      const levels = i < 2 ? Math.floor(Math.log2(Math.max(size.w, size.h))) + 1 : 1;
      gl.texStorage2D(gl.TEXTURE_2D, levels, gl.RGBA8, size.w, size.h);
      const buffer = gl.createFramebuffer()!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      return { texture, buffer };
    });
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new ReelError(NO_DRAWING);
  }

  private dropTargets(): void {
    for (const t of this.targets) { this.gl.deleteFramebuffer(t.buffer); this.gl.deleteTexture(t.texture); }
    this.targets = [];
  }

  /** A picture (or a video's frame) handed to the graphics chip: a new texture, or `into` one there is of the same size. */
  take(picture: HTMLCanvasElement | OffscreenCanvas, into?: WebGLTexture | null): WebGLTexture {
    const { gl } = this;
    const t = into ?? this.texture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    // Canvases hold their colours already weighed by how solid they are, and the words are drawn that way.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (into) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    return t;
  }

  drop(texture: WebGLTexture): void { this.gl.deleteTexture(texture); }

  paint({ a, b, join, mix = 0, words, grain = 0 }: Painting): void {
    const { gl, size } = this;
    gl.viewport(0, 0, size.w, size.h);
    this.layer(a, this.targets[0]);
    let film = this.targets[0].texture;
    if (b && join) {
      this.layer(b, this.targets[1]);
      if (join !== 'loop') for (const t of this.targets.slice(0, 2)) { gl.bindTexture(gl.TEXTURE_2D, t.texture); gl.generateMipmap(gl.TEXTURE_2D); }
      const p = this.use(this.joined, this.targets[2].buffer);
      this.hand(p, 'uA', this.targets[0].texture, 0);
      this.hand(p, 'uB', this.targets[1].texture, 1);
      gl.uniform2f(p.at('uScreen'), size.w, size.h);
      gl.uniform1i(p.at('uJoin'), JOIN_NUMBER[join]);
      gl.uniform1f(p.at('uMix'), mix);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      film = this.targets[2].texture;
    }

    const f = b && join ? between(FINISH[a.look], FINISH[b.look], mix) : FINISH[a.look];
    const p = this.use(this.finished, null);
    this.hand(p, 'uFilm', film, 0);
    this.hand(p, 'uGrains', this.grains, 1);
    this.hand(p, 'uWords', words?.texture ?? this.grains, 2);
    gl.uniform2f(p.at('uScreen'), size.w, size.h);
    // Anywhere on the pattern, but the same place for the same frame, so a frame is always the same frame.
    gl.uniform2f(p.at('uShift'), (grain * 97) % 256, (grain * 57) % 256);
    gl.uniform1f(p.at('uUnit'), Math.min(size.w, size.h) / 720);
    gl.uniform1f(p.at('uCorners'), f.corners);
    gl.uniform1f(p.at('uGrain'), f.grain);
    gl.uniform1f(p.at('uSplit'), f.split);
    gl.uniform1f(p.at('uSoftness'), f.soft);
    gl.uniform1f(p.at('uLines'), f.lines);
    gl.uniform1f(p.at('uWordsShown'), words?.shown ?? 0);
    if (words) gl.uniform4f(p.at('uWordsAt'), words.at.x, words.at.y, words.at.w, words.at.h);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private layer(l: Layer, to: Target): void {
    const { gl, size } = this;
    const p = this.use(this.shot, to.buffer);
    this.hand(p, 'uPicture', l.picture, 0);
    this.hand(p, 'uSoft', l.whole?.soft ?? l.picture, 1);
    gl.uniform4f(p.at('uView'), l.view.x, l.view.y, l.view.w, l.view.h);
    gl.uniform1i(p.at('uWhole'), l.whole ? 1 : 0);
    if (l.whole) {
      const { at, view } = l.whole;
      gl.uniform4f(p.at('uCard'), at.x, at.y, at.w, at.h);
      gl.uniform4f(p.at('uSoftView'), view.x, view.y, view.w, view.h);
    }
    gl.uniform2f(p.at('uScreen'), size.w, size.h);
    gl.uniform1i(p.at('uLook'), LOOK_NUMBER[l.look]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  private use(p: Program, to: WebGLFramebuffer | null): Program {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
    gl.useProgram(p.program);
    gl.uniform1i(p.at('uLast'), to ? 0 : 1);
    return p;
  }

  private hand(p: Program, name: string, texture: WebGLTexture, unit: number): void {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.uniform1i(p.at(name), unit);
    gl.activeTexture(gl.TEXTURE0);
  }
}

function program(gl: WebGL2RenderingContext, code: string): Program {
  const p = gl.createProgram()!;
  for (const [kind, text] of [[gl.VERTEX_SHADER, COVER], [gl.FRAGMENT_SHADER, code]] as const) {
    const s = gl.createShader(kind)!;
    gl.shaderSource(s, text);
    gl.compileShader(s);
    gl.attachShader(p, s);
    gl.deleteShader(s); // it stays for as long as the program does
  }
  gl.bindAttribLocation(p, 0, 'corner');
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    console.error('reel:', gl.getProgramInfoLog(p), ...(gl.getAttachedShaders(p) ?? []).map((s) => gl.getShaderInfoLog(s)));
    throw new ReelError(NO_DRAWING);
  }
  const places = new Map<string, WebGLUniformLocation | null>();
  return {
    program: p,
    at: (name) => {
      if (!places.has(name)) places.set(name, gl.getUniformLocation(p, name));
      return places.get(name)!;
    },
  };
}

/** Film grain, 256 dots square, softened a little so it isn't mere speckle. The same every time it is made. */
export function grainPattern(): Uint8Array {
  const side = 256;
  let seed = 7;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed + 0.5) / 2 ** 32;
  };
  const rough = Float32Array.from({ length: side * side }, () => Math.sqrt(-2 * Math.log(random())) * Math.cos(2 * Math.PI * random()));
  const at = (x: number, y: number) => rough[((y + side) % side) * side + ((x + side) % side)];
  const out = new Float32Array(side * side);
  let sum = 0;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const v = at(x, y) + 0.36 * (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) + 0.13 * (at(x - 1, y - 1) + at(x + 1, y - 1) + at(x - 1, y + 1) + at(x + 1, y + 1));
    out[y * side + x] = v;
    sum += v * v;
  }
  const spread = Math.sqrt(sum / out.length);
  // An eighth of the range is one measure of spread: the finish multiplies it back.
  return Uint8Array.from(out, (v) => Math.min(255, Math.max(0, Math.round((0.5 + v / spread / 8) * 255))));
}
