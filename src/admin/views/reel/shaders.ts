/**
 * What the graphics chip is told to do for each dot of the picture. The numbers for the joins and
 * the filters are those of the sample Andy chose from (2026-12-30).
 *
 * A frame is made in up to three steps (paint.ts): each shot in its place and in its filter's
 * colours; the two of them joined, during a join; and the finish over it all, with the words.
 */
import type { Join, Look } from '../../reel.ts';

/** The parts of a filter that lie over the whole screen and not on the picture: they can go from one to another during a join. */
export interface Finish {
  /** Darker corners. */
  corners: number;
  grain: number;
  /** Red and blue pulled apart, and the picture softened, in dots of a screen 720 high. */
  split: number;
  soft: number;
  /** Lines across, as on a tape. */
  lines: number;
}

const PLAIN: Finish = { corners: 0, grain: 0, split: 0, soft: 0, lines: 0 };
export const FINISH: Record<Look, Finish> = {
  'as-shot': PLAIN,
  'warm-film': { ...PLAIN, corners: 0.16, grain: 0.014 },
  'faded-print': { ...PLAIN, corners: 0.08, grain: 0.012 },
  'neon-night': { ...PLAIN, corners: 0.14 },
  'mountain-air': PLAIN,
  camcorder: { corners: 0.1, grain: 0.022, split: 5, soft: 1.7, lines: 0.16 },
  'black-and-white': { ...PLAIN, corners: 0.14, grain: 0.024 },
};

/** Part of the way from one finish to another. */
export function between(a: Finish, b: Finish, mix: number): Finish {
  const out = { ...a };
  for (const k of Object.keys(a) as (keyof Finish)[]) out[k] = a[k] + (b[k] - a[k]) * mix;
  return out;
}

/** The numbers the code below knows the filters and the joins by. */
export const LOOK_NUMBER: Record<Look, number> = {
  'as-shot': 0, 'warm-film': 1, 'faded-print': 2, 'neon-night': 3, 'mountain-air': 4, camcorder: 5, 'black-and-white': 6,
};
export const JOIN_NUMBER: Record<Exclude<Join, 'fly'> | 'loop', number> = { cut: 0, whip: 1, zoom: 2, melt: 3, loop: 0 };

/** One triangle that covers the screen. `at` is 0 to 1 across and down; everything is kept top row first until the last step. */
export const COVER = `#version 300 es
in vec2 corner;
out vec2 at;
uniform bool uLast;
void main() {
  at = corner * .5 + .5;
  if (uLast) at.y = 1. - at.y;
  gl_Position = vec4(corner, 0., 1.);
}`;

const HEAD = `#version 300 es
precision highp float;
in vec2 at;
out vec4 dot_;
float light(vec3 c) { return (c.r + c.g + c.b) / 3.; }
float ease(float t) { t = clamp(t, 0., 1.); return t * t * (3. - 2. * t); }
`;

export const SHOT = `${HEAD}
uniform sampler2D uPicture, uSoft;
uniform vec4 uView;      // the part of the picture on the screen: where it starts, and how much of it
uniform bool uWhole;     // the whole picture, lying on a soft copy of itself
uniform vec4 uCard, uSoftView;
uniform vec2 uScreen;
uniform int uLook;

vec3 rich(vec3 c, float k) { float l = light(c); return l + (c - l) * k; }
vec3 curve(vec3 c, float k) { c = clamp(c, 0., 1.); return c + k * .08 * sin((c - .5) * 6.2831853); }

vec3 look(vec3 c) {
  float l = light(c), d = 1. - l;
  if (uLook == 1) { // warm film: lifted blacks, gold in the lights, teal in the shadows
    c = clamp(rich(c, 1.12), 0., 1.);
    c += .055 * sin((c - .5) * 3.14159265);
    c += d * d * vec3(-.01, .018, .035) + pow(l, 1.5) * vec3(.045, .008, -.055);
    return .035 + c * .955;
  }
  if (uLook == 2) return .12 + .8 * rich(c, .72) + d * vec3(0., .02, .03) + l * vec3(.03, 0., -.05);
  if (uLook == 3) return curve(rich(c, 1.35), 1.4) * .94 + d * d * vec3(.05, .01, .09) + l * l * vec3(.05, -.01, .03);
  if (uLook == 4) return curve(rich(c, .9), 1.) + d * vec3(-.03, .03, .06) + l * vec3(.02, .02, 0.);
  if (uLook == 5) return .06 + .9 * rich(c, 1.25);
  if (uLook == 6) return curve(vec3(pow(l, 1.05)), 1.5);
  return c;
}

void main() {
  vec3 c;
  if (uWhole) {
    vec2 p = at * uScreen;
    vec3 back = textureLod(uSoft, uSoftView.xy + at * uSoftView.zw, 0.).rgb * .72;
    vec2 in_ = min(p - uCard.xy, uCard.xy + uCard.zw - p);
    float off = length(min(in_, 0.)) / uScreen.y;
    back *= 1. - .4 * exp(-off * off * 900.);
    vec3 front = textureLod(uPicture, clamp((p - uCard.xy) / uCard.zw, 0., 1.), 0.).rgb;
    c = mix(back, front, clamp(min(in_.x, in_.y) + .5, 0., 1.));
  } else c = textureLod(uPicture, uView.xy + at * uView.zw, 0.).rgb;
  dot_ = vec4(clamp(look(c), 0., 1.), 1.);
}`;

export const JOINED = `${HEAD}
uniform sampler2D uA, uB;
uniform vec2 uScreen;
uniform int uJoin;
uniform float uMix;

// Past the edge a picture is its own mirror, as if it went on.
vec2 mirror(vec2 p) { return 1. - abs(1. - mod(p, 2.)); }

// Whip: both slide by, the second hard behind the first, smeared as far as they move in a frame.
vec3 whip() {
  const int N = 28;
  float spread = .096;
  float reach = abs(ease(uMix + spread * .5) - ease(uMix - spread * .5)) * uScreen.x;
  float blur = log2(max(1., reach / float(N)));
  vec3 sum = vec3(0.);
  for (int i = 0; i < N; i++) {
    float x = at.x + ease(uMix + ((float(i) + .5) / float(N) - .5) * spread);
    sum += x < 1. ? textureLod(uA, vec2(x, at.y), blur).rgb : textureLod(uB, vec2(x - 1., at.y), blur).rgb;
  }
  return sum / float(N);
}

// Zoom through: into the middle of one, and out of it into the next, with a touch of light between.
vec3 through() {
  const int N = 20;
  bool first = uMix < .5;
  float push = pow((first ? uMix : 1. - uMix) * 2., 2.2);
  float most = first ? 1.5 * push : .9 * push;
  float more = first ? .12 : .25;
  vec2 p = at - .5;
  float reach = length(p * uScreen) * abs(1. / (1. + most) - 1. / (1. + most * (1. + more * 7.)));
  float blur = log2(max(1., reach / float(N)));
  vec3 sum = vec3(0.);
  for (int i = 0; i < N; i++) {
    vec2 q = .5 + p / (1. + most * (1. + more * 7. * float(i) / float(N - 1)));
    sum += first ? textureLod(uA, q, blur).rgb : textureLod(uB, q, blur).rgb;
  }
  float flash = clamp(1. - abs(uMix - .5) * 7., 0., 1.) * .25;
  return mix(sum / float(N), vec3(1.), flash);
}

// How light it is round a point, from a small copy of the picture.
float around(sampler2D s, vec2 p, float level) {
  vec2 o = exp2(level) / uScreen * .75;
  return (light(textureLod(s, p, level).rgb) * 2. + light(textureLod(s, p + vec2(o.x, o.y), level).rgb) + light(textureLod(s, p + vec2(-o.x, o.y), level).rgb)
    + light(textureLod(s, p + vec2(o.x, -o.y), level).rgb) + light(textureLod(s, p - o, level).rgb)) / 6.;
}
// Which way the lights and darks of A have to move to lie where B's do, at one size of detail.
vec2 pull(vec2 p, float level) {
  vec2 o = exp2(level) / uScreen;
  float a = around(uA, p, level), b = around(uB, p, level);
  vec2 slope = .25 * vec2(
    around(uA, p + vec2(o.x, 0.), level) - around(uA, p - vec2(o.x, 0.), level) + around(uB, p + vec2(o.x, 0.), level) - around(uB, p - vec2(o.x, 0.), level),
    around(uA, p + vec2(0., o.y), level) - around(uA, p - vec2(0., o.y), level) + around(uB, p + vec2(0., o.y), level) - around(uB, p - vec2(0., o.y), level));
  return (a - b) * slope / (dot(slope, slope) + .004) * exp2(level);
}
// Melt: the shapes of each run towards the other's while one fades into the other.
vec3 melt() {
  vec2 far = pull(at, 7.) * 1.5 + pull(at, 6.) * 1.3 + pull(at, 5.) * .5;
  float most = min(uScreen.x, uScreen.y) * .3;
  far *= most / (most + length(far));
  far /= uScreen;
  float e = ease(uMix);
  vec3 a = textureLod(uA, mirror(at - far * e), 0.).rgb;
  vec3 b = textureLod(uB, mirror(at + far * (1. - e)), 0.).rgb;
  return mix(a, b, ease((uMix - .25) / .5));
}

void main() {
  vec3 c;
  if (uJoin == 1) c = whip();
  else if (uJoin == 2) c = through();
  else if (uJoin == 3) c = melt();
  else c = mix(textureLod(uA, at, 0.).rgb, textureLod(uB, at, 0.).rgb, uMix);
  dot_ = vec4(c, 1.);
}`;

export const FINISHED = `${HEAD}
uniform sampler2D uFilm, uGrains, uWords;
uniform vec2 uScreen, uShift;
uniform float uUnit, uCorners, uGrain, uSplit, uSoftness, uLines, uWordsShown;
uniform vec4 uWordsAt;

// A little soft, more so across than down, as tape is.
vec3 smear(vec2 p) {
  vec2 o = vec2(1.6, .8) * uSoftness * uUnit / uScreen;
  vec3 c = textureLod(uFilm, p, 0.).rgb * .28;
  c += (textureLod(uFilm, p + vec2(o.x, 0.), 0.).rgb + textureLod(uFilm, p - vec2(o.x, 0.), 0.).rgb) * .18;
  c += (textureLod(uFilm, p + vec2(0., o.y), 0.).rgb + textureLod(uFilm, p - vec2(0., o.y), 0.).rgb) * .1;
  c += (textureLod(uFilm, p + o, 0.).rgb + textureLod(uFilm, p - o, 0.).rgb) * .08;
  return c;
}

void main() {
  vec3 c;
  if (uSplit + uSoftness > .001) {
    vec2 s = vec2(uSplit * uUnit / uScreen.x, 0.);
    c = vec3(smear(at - s).r, smear(at).g, smear(at + s).b);
  } else c = textureLod(uFilm, at, 0.).rgb;
  vec2 p = at * uScreen;
  c *= 1. - uLines * (.5 - .5 * cos(p.y / uUnit * 6.2831853 / 4.));
  vec2 m = at * 2. - 1.;
  c = clamp(c * (1. - uCorners * clamp(length(m) - .55, 0., 1.)), 0., 1.);
  // Less of it in the darkest parts, as in film, and on a small sample, where each speck is a larger share of the picture.
  float grain = uGrain * (.4 + .6 * smoothstep(0., .3, light(c))) * min(1., .3 + .7 * uUnit);
  c += (textureLod(uGrains, (floor(p) + uShift + .5) / 256., 0.).r - .5) * 8. * grain;
  if (uWordsShown > 0.) {
    vec2 q = (p - uWordsAt.xy) / uWordsAt.zw;
    if (all(greaterThanEqual(q, vec2(0.))) && all(lessThanEqual(q, vec2(1.)))) {
      vec4 w = textureLod(uWords, q, 0.) * uWordsShown; // letters and shadow together, already weighed by how solid they are
      c = c * (1. - w.a) + w.rgb;
    }
  }
  dot_ = vec4(c, 1.);
}`;
