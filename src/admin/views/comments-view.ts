/** The words /admin/comments says about what just happened. Pure, and safe in the browser. */

/** The server's own words for an error, where the page has better ones. */
export const KNOWN_ERRORS: Record<string, string> = {
  conflict: 'someone changed it in the meantime — reload the page',
  gone: 'that comment is no longer waiting — reload the page',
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

/** `n` is how many they have waiting, the one beside the button included. */
export const confirmTrust = (name: string, n: number) =>
  `Trust ${name}? ${n === 1 ? 'This comment is' : `All ${n} of their waiting comments are`} published now. After this, whatever is sent from the same browser goes on the site without waiting for you.`;

export const trustedNote = (hosted: boolean, name: string, published: number, commit: string | null) =>
  `You trust ${name} now. ${publishedNote(hosted, published, commit)}`;

export const confirmUntrust = (name: string) =>
  `Stop trusting ${name}? Their next comments wait for you again. What they have already posted stays up, badge and all.`;

/** A comment on the site without the badge. */
export interface Unbadged { path: string; version: string; name: string; /** ISO time it was sent. */ date: string; /** Its day and entry, to know it by. */ on: string }

/**
 * Comments signed with a trusted reader's name and sent before they were trusted (`at`). One sent since,
 * and still without the badge, came from another browser: a second phone, or somebody using the name.
 */
export const earlierThan = <C extends { name: string; date: string }>(t: { name: string; at: string }, all: C[]) =>
  all.filter((c) => c.name === t.name && Date.parse(c.date) < Date.parse(t.at));

export const badgeLabel = (n: number) => `Badge ${n} earlier ${n === 1 ? 'comment' : 'comments'}`;

/** `on` is the day and entry of each. */
export const confirmBadge = (name: string, on: string[]) => [
  `Put the “Honorary West Virginian” badge on ${on.length === 1 ? 'this comment' : `these ${on.length} comments`} signed “${name}”? Anyone could have typed that name, so only do it if you know ${on.length === 1 ? 'it is' : 'they are all'} theirs.`,
  '',
  ...on.slice(0, 12).map((x) => `• ${x}`),
  ...(on.length > 12 ? [`and ${on.length - 12} more`] : []),
].join('\n');

export const badgedNote = (hosted: boolean, n: number, commit: string | null) => hosted
  ? `Badged ${n} as ${commit}. ${n === 1 ? 'It shows' : 'They show'} on the site in a minute or two.`
  : `Badged ${n} on this laptop as ${commit}. Publish from the Tags page.`;

export const untrustedNote = (name: string) => `${name}’s next comments will wait for you.`;

export const takenDownNote = (commit: string | null) => `Taken down (${commit}). The site updates in a minute or two.`;

/** The ticked ids in the order they are listed, leaving out any no longer there. */
export const chosenIds = (waiting: { id: string }[], picked: ReadonlySet<string>) =>
  waiting.filter((c) => picked.has(c.id)).map((c) => c.id);
