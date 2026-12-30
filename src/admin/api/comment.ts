/**
 * POST /api/comment — a reader's comment, from the form under every entry.
 *
 * Public. Works as a plain form post with no JavaScript (answers with a redirect
 * back to the entry, to an anchor that shows the outcome), and as a fetch from
 * the page's small script (answers JSON, so the text survives an error).
 * Everything else is in comments.ts.
 *
 * With the header `x-comment-as: owner` it is one of the two of you, writing from the
 * page itself: signed with your name from the session, never from the form, and on the
 * site at once. The page only sends that from a browser carrying the admin's mark, but
 * the mark is no key, so the session is checked here. As with any admin write (guard.ts),
 * it takes a matching Origin and a header another website's form cannot set. It is not
 * the admin's own header because this one is named in the public pages, and that one in
 * a public page is how scripts/verify-build.ts knows the admin has leaked.
 */
import type { APIRoute } from 'astro';
import { commentAs, submit, type Outcome } from '../comments.ts';
import { json, sameOrigin, userOf } from '../guard.ts';
import { HOSTED } from '../mode.ts';
import { ConflictError } from '../store/index.ts';
import { readerOf } from '../trusted.ts';

export const prerender = false;

/** `signedout`: the session is over, so it can't be signed. `gone`: the comment it answers was taken down. `failed`: GitHub said no. */
async function fromOwner(request: Request, form: FormData, entry: string): Promise<Response> {
  const user = HOSTED ? userOf(request) : null;
  // An address that is neither's has no name to sign with, and must never sign with itself.
  if (!user?.who) return json({ outcome: 'signedout' }, 403);
  try {
    const replyTo = String(form.get('replyTo') ?? '') || undefined;
    const done = await commentAs({ who: user.who, name: user.name }, { entry, replyTo, body: form.get('body') }, user.author);
    return done ? json({ outcome: 'live' }) : json({ outcome: 'invalid' }, 400);
  } catch (e) {
    if (e instanceof ConflictError) return json({ outcome: 'gone' }, 409);
    console.error('[comments] a reply could not be published:', (e as Error).message);
    return json({ outcome: 'failed' }, 502);
  }
}

export const POST: APIRoute = async ({ request, clientAddress }) => {
  if (!sameOrigin(request)) return new Response('forbidden', { status: 403 });

  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json');
  const form = await request.formData().catch(() => null);
  const entry = String(form?.get('entry') ?? '');
  if (form && request.headers.get('x-comment-as') === 'owner') return fromOwner(request, form, entry);

  let ip = '';
  try { ip = clientAddress; } catch { /* not available in every runtime */ }

  // Which browser this is, in case you trust its reader. Every answer sets it, so a robot learns nothing from it.
  const reader = readerOf(request);

  let outcome: Outcome;
  try {
    outcome = await submit({
      entry,
      replyTo: form?.get('replyTo'),
      name: form?.get('name'),
      body: form?.get('body'),
      website: form?.get('website'),
      took: form?.get('took'),
      turnstile: form?.get('cf-turnstile-response'),
      ip,
      reader: reader.id,
    });
  } catch (e) {
    console.error('[comments] submission failed:', (e as Error).message);
    outcome = 'later';
  }

  if (wantsJson) {
    return new Response(JSON.stringify({ outcome }), {
      status: outcome === 'sent' || outcome === 'live' ? 200 : outcome === 'later' ? 429 : 400,
      headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'set-cookie': reader.cookie },
    });
  }
  const back = /^[a-z0-9-]+\/[a-z0-9-]+$/.test(entry) ? `/${entry}/` : '/';
  return new Response(null, { status: 303, headers: { location: `${back}#comment-${outcome}`, 'cache-control': 'no-store', 'set-cookie': reader.cookie } });
};
