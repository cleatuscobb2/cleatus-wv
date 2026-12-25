/** The words /admin/comments says about what just happened. Pure, and safe in the browser. */

/** The server's own words for an error, where the page has better ones. */
export const KNOWN_ERRORS: Record<string, string> = {
  conflict: 'someone changed it in the meantime — reload the page',
};

/** "Publish selected", or "Publish selected (3)" once some are ticked. */
export const labelFor = (verb: string, n: number) => `${verb} selected${n ? ` (${n})` : ''}`;

export const confirmDelete = (n: number) =>
  `Delete ${n} ${n === 1 ? 'comment' : 'comments'} for good? They are not kept anywhere.`;

export const CONFIRM_TAKE_DOWN =
  'Take this comment off the site? It is removed from the site’s files; only the git history keeps a record.';

export const publishedNote = (hosted: boolean, published: number, commit: string | null) => hosted
  ? `Published ${published} as ${commit}. They appear on the site in a minute or two.`
  : `Saved ${published} on this laptop as ${commit}. Publish from the Tags page.`;

export const takenDownNote = (commit: string | null) => `Taken down (${commit}). The site updates in a minute or two.`;

/** The ticked ids in the order they are listed, leaving out any no longer there. */
export const chosenIds = (waiting: { id: string }[], picked: ReadonlySet<string>) =>
  waiting.filter((c) => picked.has(c.id)).map((c) => c.id);
