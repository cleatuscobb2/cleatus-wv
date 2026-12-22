// What a lazy panel says when its code didn't load. Plain logic, tested with node:test.

export const RETRY = "This panel couldn't load.";
export const RELOAD = 'The page has been updated. Reload to get the new version.';

/**
 * The browsers' own words for an import() whose file couldn't be fetched: a dropped connection,
 * or a chunk that a deploy has since replaced (Chrome, Safari, Firefox, and bundlers' ChunkLoadError).
 */
export function isMissingChunk(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  if (e.name === 'ChunkLoadError') return true;
  return /dynamically imported module|importing a module script failed|loading chunk .* failed/i.test(e.message);
}

/**
 * The first failure offers a retry (Wi-Fi drops). A missing chunk that fails again is most
 * likely gone for good, replaced by a deploy, so the page itself needs a reload.
 */
export function lazyNote(failures: number, e: unknown): { text: string; action: 'retry' | 'reload' } {
  if (failures >= 2 && isMissingChunk(e)) return { text: RELOAD, action: 'reload' };
  return { text: RETRY, action: 'retry' };
}
