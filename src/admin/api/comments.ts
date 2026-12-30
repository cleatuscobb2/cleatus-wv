/**
 * POST /api/admin/comments — moderate readers' comments.
 *
 *   { action: 'publish', ids }        commit these pending comments (one commit), then drop them from the queue
 *   { action: 'delete',  ids }        drop these pending comments; nothing is kept
 *   { action: 'remove',  path, version, replies? }  take down a published comment (a commit that deletes its file),
 *                                     with the replies under it, [{ path, version }], that the page showed
 *   { action: 'reply',   body, path }  answer a published comment, signed by whichever of you is signed in
 *   { action: 'reply',   body, id }   the same for a waiting one, which is published with it
 *   { action: 'trust',   id }         trust the browser that sent this pending comment: everything it has waiting
 *                                     is published now, and what it sends later publishes itself (../trusted.ts)
 *   { action: 'badge',   comments }   put the reader badge on these published comments, [{ path, version }]: for a trusted
 *                                     reader's from before they were trusted. You vouch for them; a name alone proves nothing
 *   { action: 'untrust', reader }     its later comments wait again; what is published stays
 */
import type { APIRoute } from 'astro';
import { getStore, ConflictError } from '../store/index.ts';
import { badgeComments, commentAs, commentPath, commitComments, dropPending, pending, type Me, type Pending } from '../comments.ts';
import { guard, json, userOf } from '../guard.ts';
import { HOSTED } from '../mode.ts';
import { COMMENT_PATH } from '../store/types.ts';
import { READER_ID, isTrusted, trust, untrust } from '../trusted.ts';

export const prerender = false;

const publishing = (chosen: Pending[]) =>
  `Publish ${chosen.length} ${chosen.length === 1 ? 'comment' : 'comments'} (${[...new Set(chosen.map((p) => p.entry))].join(', ')})`;

/** `[{ path, version }]` as the page sent it, or null if any of it isn't a published comment. */
function commentsIn(list: unknown): { path: string; version: string }[] | null {
  const all = (Array.isArray(list) ? list : []).slice(0, 200).map((c) => ({ path: String(c?.path ?? ''), version: String(c?.version ?? '') }));
  return all.some((c) => !COMMENT_PATH.test(c.path) || !c.version) ? null : all;
}

/** Whose name a reply goes out under. On the laptop there is no sign-in, and it is Andy's. */
function me(request: Request): Me | null {
  if (!HOSTED) return { who: 'andy', name: 'Andy' };
  const user = userOf(request);
  return user?.who ? { who: user.who, name: user.name } : null;
}

export const POST: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;
  const author = HOSTED ? userOf(request)?.author : undefined;

  let body: { action?: unknown; ids?: unknown; id?: unknown; reader?: unknown; path?: unknown; version?: unknown; comments?: unknown; replies?: unknown; body?: unknown };
  try { body = await request.json(); } catch { return json({ error: 'expected JSON' }, 400); }
  const ids = Array.isArray(body.ids) ? body.ids.map(String).slice(0, 200) : [];

  try {
    if (body.action === 'delete') {
      await dropPending(ids);
      return json({ deleted: ids.length });
    }

    if (body.action === 'publish') {
      const chosen = (await pending()).filter((p) => ids.includes(p.id));
      if (!chosen.length) return json({ commit: null, published: 0 });
      const result = await commitComments(chosen, publishing(chosen), author);
      // Only once they are safely committed.
      await dropPending(chosen.map((p) => p.id));
      return json({ commit: result.commit, published: chosen.length });
    }

    if (body.action === 'trust') {
      const all = await pending();
      const from = all.find((p) => p.id === body.id);
      if (!from) return json({ error: 'gone' }, 404);
      if (!from.reader) return json({ error: 'that comment came in before the site remembered browsers' }, 400);
      const theirs = all.filter((p) => p.reader === from.reader);
      const already = await isTrusted(from.reader);
      const trusted = await trust(from.reader, from.name);
      let result;
      try {
        result = await commitComments(theirs, publishing(theirs), author);
      } catch (e) {
        // All or nothing: an error on the page must not leave someone trusted.
        if (!already) await untrust(from.reader);
        throw e;
      }
      const ids = theirs.map((p) => p.id);
      await dropPending(ids);
      return json({ trusted, ids, commit: result.commit, published: ids.length });
    }

    if (body.action === 'badge') {
      const chosen = commentsIn(body.comments);
      if (!chosen?.length) return json({ error: 'not a comment' }, 400);
      const result = await badgeComments(chosen, author);
      return json({ commit: result.commit, badged: chosen.length, versions: result.versions });
    }

    if (body.action === 'reply') {
      const who = me(request);
      if (!who) return json({ error: 'the site can’t tell which of you is signed in, so it can’t sign the reply' }, 400);
      const from = body.id == null ? undefined : (await pending()).find((p) => p.id === body.id);
      if (body.id != null && !from) return json({ error: 'gone' }, 404);
      const path = from ? commentPath(from) : String(body.path ?? '');
      if (!COMMENT_PATH.test(path)) return json({ error: 'not a comment' }, 400);
      const [trip, slug, file] = path.split('/').slice(-3);
      const done = await commentAs(who, { entry: `${trip}/${slug}`, replyTo: file.replace(/\.json$/, ''), body: body.body }, author, from ? [from] : []);
      if (!done) return json({ error: 'a reply is between 1 and 4,000 characters' }, 400);
      if (from) await dropPending([from.id]);
      const { own, commit, version } = done;
      return json({ commit, reply: { path: commentPath(own), version, name: own.name, by: own.by, body: own.body } });
    }

    if (body.action === 'untrust') {
      const reader = String(body.reader ?? '');
      if (!READER_ID.test(reader)) return json({ error: 'not a reader' }, 400);
      await untrust(reader);
      return json({ untrusted: true });
    }

    if (body.action === 'remove') {
      const path = String(body.path ?? '');
      const replies = commentsIn(body.replies);
      const folder = path.slice(0, path.lastIndexOf('/') + 1);
      if (!COMMENT_PATH.test(path) || !replies || replies.some((r) => r.path === path || !r.path.startsWith(folder))) return json({ error: 'not a comment' }, 400);
      const under = replies.length ? ` and ${replies.length} under it` : '';
      const result = await getStore().write(
        [{ path, version: String(body.version ?? '') }, ...replies].map((c) => ({ path: c.path, remove: true as const, baseVersion: c.version })),
        `Remove comment ${path.replace(/^src\/content\/comments\//, '')}${under}`,
        author,
      );
      return json({ commit: result.commit });
    }
  } catch (e) {
    if (e instanceof ConflictError) return json({ error: 'conflict', paths: e.paths }, 409);
    return json({ error: (e as Error).message }, 500);
  }
  return json({ error: 'unknown action' }, 400);
};
