/**
 * POST /api/admin/comments — moderate readers' comments.
 *
 *   { action: 'publish', ids }        commit these pending comments (one commit), then drop them from the queue
 *   { action: 'delete',  ids }        drop these pending comments; nothing is kept
 *   { action: 'remove',  path, version }  take down a published comment (a commit that deletes its file)
 *   { action: 'trust',   id }         trust the browser that sent this pending comment: everything it has waiting
 *                                     is published now, and what it sends later publishes itself (../trusted.ts)
 *   { action: 'badge',   comments }   put the reader badge on these published comments, [{ path, version }]: for a trusted
 *                                     reader's from before they were trusted. You vouch for them; a name alone proves nothing
 *   { action: 'untrust', reader }     its later comments wait again; what is published stays
 */
import type { APIRoute } from 'astro';
import { getStore, ConflictError } from '../store/index.ts';
import { badgeComments, commitComments, dropPending, pending, type Pending } from '../comments.ts';
import { guard, json, userOf } from '../guard.ts';
import { HOSTED } from '../mode.ts';
import { COMMENT_PATH } from '../store/types.ts';
import { READER_ID, isTrusted, trust, untrust } from '../trusted.ts';

export const prerender = false;

const publishing = (chosen: Pending[]) =>
  `Publish ${chosen.length} ${chosen.length === 1 ? 'comment' : 'comments'} (${[...new Set(chosen.map((p) => p.entry))].join(', ')})`;

export const POST: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;
  const author = HOSTED ? userOf(request)?.author : undefined;

  let body: { action?: unknown; ids?: unknown; id?: unknown; reader?: unknown; path?: unknown; version?: unknown; comments?: unknown };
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
      const chosen = (Array.isArray(body.comments) ? body.comments : []).slice(0, 200)
        .map((c) => ({ path: String(c?.path ?? ''), version: String(c?.version ?? '') }));
      if (!chosen.length || chosen.some((c) => !COMMENT_PATH.test(c.path) || !c.version)) return json({ error: 'not a comment' }, 400);
      const result = await badgeComments(chosen, author);
      return json({ commit: result.commit, badged: chosen.length, versions: result.versions });
    }

    if (body.action === 'untrust') {
      const reader = String(body.reader ?? '');
      if (!READER_ID.test(reader)) return json({ error: 'not a reader' }, 400);
      await untrust(reader);
      return json({ untrusted: true });
    }

    if (body.action === 'remove') {
      const path = String(body.path ?? '');
      if (!COMMENT_PATH.test(path)) return json({ error: 'not a comment' }, 400);
      const result = await getStore().write(
        [{ path, remove: true, baseVersion: String(body.version ?? '') }],
        `Remove comment ${path.replace(/^src\/content\/comments\//, '')}`,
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
