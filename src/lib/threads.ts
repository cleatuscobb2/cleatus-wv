/**
 * Replies under the comments they answer.
 *
 * One step in and no further: a reply to a reply stays in the same thread, in the order it was
 * sent, and says whom it answers. Deeper steps would leave a phone a few words to the line.
 */
export interface Threaded {
  /** The comment's own id: its file's name. */
  id: string;
  /** The id of the comment it answers. */
  replyTo?: string;
  /** When it was sent, as anything that sorts. */
  at: number;
}

export interface Thread<C> {
  first: C;
  /** `to` is the comment a reply answers, when that isn't the thread's first. */
  replies: { reply: C; to?: C }[];
}

/** One entry's comments as threads, oldest first. A reply to something no longer there stands on its own. */
export function threads<C extends Threaded>(all: C[]): Thread<C>[] {
  const byId = new Map(all.map((c) => [c.id, c]));
  const answered = (c: C) => (c.replyTo ? byId.get(c.replyTo) : undefined);
  const top = (c: C): C => {
    const seen = new Set<C>();
    let at = c;
    for (let up = answered(at); up; up = answered(at)) {
      if (seen.has(at)) return c; // files that answer each other in a ring: only a hand edit could do that
      seen.add(at);
      at = up;
    }
    return at;
  };
  const sorted = [...all].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
  const out = new Map(sorted.filter((c) => top(c) === c).map((c) => [c, { first: c, replies: [] } as Thread<C>]));
  for (const c of sorted) {
    const first = top(c);
    if (first === c) continue;
    const to = answered(c);
    out.get(first)!.replies.push({ reply: c, ...(to && to !== first ? { to } : {}) });
  }
  return [...out.values()];
}

/** Every reply under a comment, replies to those included. */
export function repliesUnder<C extends { id: string; replyTo?: string }>(id: string, all: C[]): C[] {
  const out = new Set<C>();
  const from = [id];
  for (let up = from.pop(); up !== undefined; up = from.pop()) {
    for (const c of all) if (c.replyTo === up && c.id !== id && !out.has(c)) { out.add(c); from.push(c.id); }
  }
  return [...out];
}
