/**
 * A video being saved, for whatever it is saved with (a picture, picture.ts; an entry,
 * api/entry.ts): what its receipts must add up to, which files it comes to, and which go when it
 * is taken off.
 *
 * A new video is only what the server's own receipts say it is (receipt.ts). The page hands those
 * back, and nothing else it says about a video is read.
 */
import { MAX_FULL_BYTES, MAX_PARTS, videoPaths, type PictureVideo } from './video-rules.ts';
import type { Receipt } from './receipt.ts';

/** Reads a receipt, or gives null for one this server didn't write. Passed in, so this file stays free of keys. */
export type OpenReceipt = (receipt: unknown) => Receipt | null;

export interface NewVideo {
  video: PictureVideo;
  /** Its clip, then its parts in order: where each goes, and the store's token for it. */
  files: { path: string; token: string }[];
}

/** The video whose still is `still`, from the receipts the page sent (`VideoSent`), or what is wrong with them in words fit to show. */
export function newVideo(still: string, sent: unknown, open: OpenReceipt): NewVideo | string {
  const { clip, parts } = (sent ?? {}) as { clip?: unknown; parts?: unknown };
  if (!Array.isArray(parts) || !parts.length || parts.length > MAX_PARTS) return 'a video didn’t arrive in full — add it again';
  const light = open(clip);
  const pieces = parts.map(open);
  if (!light || pieces.some((r) => !r)) return 'a video’s upload has expired — add it again';
  const first = pieces[0]!;
  if (light.kind !== 'clip' || first.kind !== 'first' || pieces.slice(1).some((r) => r!.kind !== 'rest')) {
    return 'a video’s pieces are out of order — add it again';
  }
  const bytes = pieces.reduce((n, r) => n + r!.bytes, 0);
  if (bytes !== first.total || bytes > MAX_FULL_BYTES) return 'a video didn’t arrive in full — add it again';

  const at = videoPaths(still);
  return {
    video: { src: at.src, clip: at.clip, secs: Math.max(0.1, Math.round(first.secs * 10) / 10), bytes, parts: pieces.length, sound: first.sound },
    files: [{ path: at.clipFile, token: light.token }, ...pieces.map((r, n) => ({ path: at.partFile(n + 1), token: r!.token }))],
  };
}

/**
 * The files that go when a video is taken off: its clip and its parts, unlike a photograph's file.
 * They are large, and the still stays behind as every removed photograph does, which keeps its
 * number from being used again. A part that isn't there is no matter (store/types.ts), so with no
 * count to go by every number a part could have is named.
 */
export function videoFiles(still: string, parts = MAX_PARTS): string[] {
  const at = videoPaths(still);
  return [at.clipFile, ...Array.from({ length: parts }, (_, n) => at.partFile(n + 1))];
}

const counted = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** What a save adds and takes away, for the end of its commit message: " (+2 photos, −1 video)", or nothing. */
export function mediaNote(photos: number, videosAdded: number, videosRemoved: number): string {
  const said = [
    photos > 0 ? `+${counted(photos, 'photo')}` : '',
    videosAdded ? `+${counted(videosAdded, 'video')}` : '',
    videosRemoved ? `−${counted(videosRemoved, 'video')}` : '',
  ].filter(Boolean);
  return said.length ? ` (${said.join(', ')})` : '';
}
