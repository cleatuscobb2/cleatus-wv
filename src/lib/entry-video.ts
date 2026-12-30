/**
 * What an entry's page needs to show a video, worked out from the video's still while the site
 * is built. The build has joined the full video by then (scripts/join-video.ts).
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanJpeg } from '../admin/jpeg.ts';
import { videoPaths } from '../admin/video-rules.ts';

/** The video's address and its shape (the still is the video's own size), or null when there is no video to play. */
export function entryVideo(still: string, root = process.cwd()): { src: string; w: number; h: number } | null {
  const { src } = videoPaths(still);
  if (!src.endsWith('.mp4') || !existsSync(join(root, 'public', src))) return null;
  try {
    const { width, height } = cleanJpeg(readFileSync(join(root, 'assets', still)));
    return { src, w: width, h: height };
  } catch {
    return null; // a still that can't be read must not stop the build
  }
}
