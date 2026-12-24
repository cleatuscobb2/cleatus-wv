/**
 * POST /api/admin/grammar — the grammar check's server half (grammar-core.ts
 * has the whole picture).
 *
 *   { fields: [{ id, text, mdx? }] } → { engine, text, segs, kept, unread, matches?, note? }
 *   { keep: [word, …] }              → { kept }
 *   { unkeep: [word, …] }            → { kept }
 *
 * `fields` are the boxes on the page. The reply is their plain reading text
 * and the map back to the boxes. With an Anthropic key set (ANTHROPIC_API_KEY,
 * in Vercel) the mistakes come back too, found by Claude; without one — or if
 * Claude fails — `engine` is "languagetool" and the page asks LanguageTool's
 * free service itself, from the browser, so its per-visitor limits apply to
 * the person checking and not to every site on this host.
 *
 * `kept` is the shared list of words the owners have said are right (places,
 * dishes, names), so nobody is asked about Sa Pa twice.
 *
 * Nothing here writes to the site: a check only reads.
 */
import type { APIRoute } from 'astro';
import type { Root } from 'mdast';
import { checkBody } from '../mdx.ts';
import { extract, type Field } from '../grammar-extract.ts';
import { keepable, type Match } from '../grammar-core.ts';
import { checkWithClaude, claudeConfigured } from '../grammar-claude.ts';
import { guard, json, userOf } from '../guard.ts';
import { HOSTED } from '../mode.ts';
import { countHit, kvPipeline } from '../kv.ts';

export const prerender = false;

const KEEP = 'grammar:keep';
/** A picture can have 60 photos and 50 updates, each its own box. */
const MAX_FIELDS = 160;
const MAX_FIELD = 200_000;
const MAX_TOTAL = 400_000;
const MAX_KEPT = 5_000;
const CLAUDE_PER_HOUR = 60;
/** Far past any entry. More than this would be dozens of paid requests at once, so the free checker takes it. */
const CLAUDE_MAX_CHARS = 96_000;

/** The remembered words. A store that's down mustn't stop a check. */
async function keptWords(): Promise<string[]> {
  try {
    const [flat] = await kvPipeline([['HGETALL', KEEP]]);
    return (Array.isArray(flat) ? flat : []).filter((_, i) => i % 2 === 0).map(String).sort();
  } catch {
    return [];
  }
}

function fieldsOf(raw: unknown): Field[] | null {
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_FIELDS) return null;
  const out: Field[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const f of raw as Record<string, unknown>[]) {
    const id = f?.id;
    const text = f?.text;
    if (typeof id !== 'string' || !/^[a-z0-9:_-]{1,40}$/i.test(id) || seen.has(id)) return null;
    if (typeof text !== 'string' || text.length > MAX_FIELD) return null;
    seen.add(id);
    total += text.length;
    // The page's boxes hold \n; anything else would put every position after it out by one.
    out.push({ id, text: text.replace(/\r\n?/g, '\n'), mdx: f.mdx === true });
  }
  return total <= MAX_TOTAL ? out : null;
}

const wordsOf = (raw: unknown): string[] | null =>
  Array.isArray(raw) && raw.length <= 200 ? [...new Set(raw.map(keepable).filter((w): w is string => w != null))] : null;

export const POST: APIRoute = async ({ request }) => {
  const blocked = guard(request);
  if (blocked) return blocked;
  let input: Record<string, unknown> | null;
  try { input = (await request.json()) as Record<string, unknown>; } catch { input = null; }

  if (input?.keep !== undefined || input?.unkeep !== undefined) {
    const keep = wordsOf(input.keep ?? []);
    const unkeep = wordsOf(input.unkeep ?? []);
    if (!keep || !unkeep) return json({ error: 'expected words' }, 400);
    try {
      if (keep.length) {
        const [have] = await kvPipeline([['HLEN', KEEP]]);
        if (Number(have) + keep.length > MAX_KEPT) return json({ error: 'the list of remembered words is full' }, 400);
        await kvPipeline([['HSET', KEEP, ...keep.flatMap((w) => [w, '1'])]]);
      }
      if (unkeep.length) await kvPipeline([['HDEL', KEEP, ...unkeep]]);
    } catch {
      return json({ error: 'the list of remembered words couldn\'t be reached' }, 503);
    }
    return json({ kept: await keptWords() });
  }

  const fields = fieldsOf(input?.fields);
  if (!fields) return json({ error: 'expected fields' }, 400);

  const trees: Record<string, Root | undefined> = {};
  const unread: string[] = [];
  for (const f of fields) {
    if (!f.mdx) continue;
    const checked = checkBody(f.text);
    if (checked.tree) trees[f.id] = checked.tree;
    else unread.push(f.id);
  }
  const { text, segs, passages } = extract(fields, trees);

  let matches: Match[] | undefined;
  let note: string | undefined;
  if (passages.length && claudeConfigured()) {
    const who = HOSTED ? userOf(request)?.email ?? 'someone' : 'local';
    // If the count can't be read, don't spend: but a store that's down mustn't stop a check either.
    const used = await countHit(`rl:grammar:${who}`, 3600).catch(() => null);
    if (text.length > CLAUDE_MAX_CHARS) {
      note = 'This is too long for Claude to check in one go, so the free checker was used.';
    } else if (used == null) {
      note = 'Claude’s hourly count couldn’t be read, so the free checker was used this time.';
    } else if (used > CLAUDE_PER_HOUR) {
      note = 'Claude has checked a lot in the last hour, so the free checker was used this time.';
    } else {
      try {
        matches = await checkWithClaude(passages, request.signal);
      } catch (e) {
        note = `Claude couldn’t check this (${(e as Error).message}), so the free checker was used instead.`;
      }
    }
  }

  return json({
    engine: matches ? 'claude' : 'languagetool',
    text, segs, unread,
    kept: await keptWords(),
    ...(matches ? { matches } : {}),
    ...(note ? { note } : {}),
  });
};
