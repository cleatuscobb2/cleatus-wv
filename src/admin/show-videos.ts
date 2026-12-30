/**
 * The site serves a full video joined from its parts (scripts/join-video.ts). Hosted, the build
 * after a save does that; on the laptop there is no build, so it is done here, after a save that
 * adds or removes one: only under `astro dev`, and never hosted. The script is opened when it is
 * needed and not before, so the hosted function never loads it. The save is already made, so
 * nothing that goes wrong here may undo its answer.
 */
import { HOSTED } from './mode.ts';

export async function showLocally(): Promise<void> {
  if (import.meta.env?.DEV && !HOSTED) {
    try {
      const { joinVideos } = await import('../../scripts/join-video.ts');
      await joinVideos(process.cwd());
    } catch (e) {
      console.warn(`videos: ${(e as Error).message}`);
    }
  }
}
