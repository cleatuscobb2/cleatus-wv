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

/** `replies` is how many are under it. */
export const confirmTakeDown = (replies: number) => replies
  ? `Take this comment off the site, and the ${replies === 1 ? 'reply' : `${replies} replies`} under it? They are removed from the site’s files; only the git history keeps a record.`
  : 'Take this comment off the site? It is removed from the site’s files; only the git history keeps a record.';

export const confirmLoseReply = (name: string) => `You’ve started a reply to ${name} that isn’t sent. Go on and lose it?`;

/** The start of a comment, to know it by when a reply to it is shown on its own. */
export function startOf(body: string, max = 80): string {
  const s = body.replace(/\s+/g, ' ').trim();
  const chars = [...s];
  if (chars.length <= max) return s;
  const cut = chars.slice(0, max).join('');
  return `${cut.slice(0, cut.lastIndexOf(' ') > max / 2 ? cut.lastIndexOf(' ') : undefined)}…`;
}

export const repliedNote = (hosted: boolean, name: string, commit: string | null, letThrough: boolean) => {
  const what = letThrough ? `${name}’s comment and your reply` : `Your reply to ${name}`;
  return hosted
    ? `${what} went on as ${commit}. ${letThrough ? 'They show' : 'It shows'} on the site in a minute or two.`
    : `${what} ${letThrough ? 'are' : 'is'} saved on this laptop as ${commit}. Publish from the Tags page.`;
};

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

export const takenDownNote = (commit: string | null, replies = 0) => `Taken down${replies ? ` with ${replies === 1 ? 'its reply' : `its ${replies} replies`}` : ''} (${commit}). The site updates in a minute or two.`;

/** The ticked ids in the order they are listed, leaving out any no longer there. */
export const chosenIds = (waiting: { id: string }[], picked: ReadonlySet<string>) =>
  waiting.filter((c) => picked.has(c.id)).map((c) => c.id);
