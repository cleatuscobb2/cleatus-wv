/**
 * The sizes a video is held to, in one place: the browser makes the files to these numbers
 * (views/video/prepare.ts) and the server refuses anything outside them (mp4.ts, api/video.ts).
 *
 * A video on the site is three files. The still stands in for it wherever a photograph
 * would. The clip is the light one: a few silent seconds, small enough to play on the map.
 * The full video has the sound, and is only fetched when somebody asks to watch it.
 *
 * The full video is too big for one request (Vercel stops a request at 4.5 MB), so it travels
 * and is stored in parts, and the build joins them (scripts/join-video.ts).
 */

/** The longest video the site takes, in seconds. Each second is about 200 KB in the public repository, for good. */
export const MAX_VIDEO_SECS = 60;

/** The full video: 720p, with sound. */
export const FULL = { side: 1280, bitrate: 1_500_000, audioBitrate: 96_000, fps: 30 } as const;

/** The clip for the map: silent, the first few seconds. */
export const CLIP = { side: 480, bitrate: 350_000, secs: 6, fps: 30 } as const;

/** One part of a full video, as sent and as stored. Under Vercel's request limit, with room to spare. */
export const PART_BYTES = 3_500_000;
/** The most parts a video may have: 60 seconds at the rates above is about 12 MB. */
export const MAX_PARTS = 6;
/** The most a full video may weigh. */
export const MAX_FULL_BYTES = PART_BYTES * MAX_PARTS;
/** The most a clip may weigh. */
export const MAX_CLIP_BYTES = 1_000_000;

/**
 * A video as a picture's file records it, beside the still (`src`, `w`, `h`, `caption`) of the
 * same item in `photos`. Everything that reads a picture and knows nothing of video still
 * shows the still.
 */
export interface PictureVideo {
  /** The full video as the site serves it: /video/pictures/<slug>/NN-name.mp4 (joined from its parts by the build). */
  src: string;
  /** The light clip: /photos/pictures/<slug>/NN-name-clip.mp4. */
  clip: string;
  /** Its length in seconds. */
  secs: number;
  /** The full video's size in bytes, and how many parts it is stored in. */
  bytes: number;
  parts: number;
  /** Whether it has sound. */
  sound: boolean;
}

/** What POST /api/admin/video answers. `receipt` is the server's own signed note of what it checked; a save hands it back. */
export interface VideoStaged {
  token: string;
  bytes: number;
  receipt: string;
}
/** The answer for the first part of a full video: what the server read from the file's own headers. */
export interface VideoFirstStaged extends VideoStaged {
  /** The whole file's length, every part together. */
  total: number;
  w: number;
  h: number;
  secs: number;
  sound: boolean;
}
/** What a save sends for a video that is new: the receipts, in order. A video already saved sends nothing. */
export interface VideoSent {
  clip: string;
  parts: string[];
}

/** Where a video's files go, from the still's own address: /photos/pictures/<slug>/NN-name.jpg, or /photos/<trip>/<entry>/… for one in an entry. */
export function videoPaths(still: string): { src: string; clip: string; clipFile: string; partFile(n: number): string } {
  const stem = still.replace(/^\/photos\//, '').replace(/\.jpg$/, '');
  return {
    src: `/video/${stem}.mp4`,
    clip: `/photos/${stem}-clip.mp4`,
    clipFile: `assets/photos/${stem}-clip.mp4`,
    /** Parts are numbered from 1: assets/video/<…>/<…>/NN-name.mp4.p01 */
    partFile: (n: number) => `assets/video/${stem}.mp4.p${String(n).padStart(2, '0')}`,
  };
}

/** Seconds as people read them: 0:07, 1:00. */
export function clock(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** The size a frame of `w` by `h` is brought down to so its longer side is at most `side`. Both even, as the encoders need. */
export function fitWithin(w: number, h: number, side: number): { w: number; h: number } {
  const scale = Math.min(1, side / Math.max(w, h));
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2);
  return { w: even(w), h: even(h) };
}

/** Where each part of a file of `bytes` starts and ends. */
export function partsOf(bytes: number, part = PART_BYTES): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  for (let start = 0; start < bytes; start += part) out.push({ start, end: Math.min(bytes, start + part) });
  return out;
}
