/**
 * Readers you trust: their comments go on the site without waiting for you.
 *
 * It is the browser that is trusted, never the name. A comment carries only the name someone
 * typed, and the names are on the page for anyone to copy, so a name proves nothing. Instead,
 * sending a comment leaves a long random mark in that browser (a cookie), and trusting a reader
 * means remembering that mark. On another phone they start again as a stranger.
 *
 * The mark itself is never stored here, only its fingerprint, so nothing in the store could be
 * used to pass as someone. The fingerprint is kept with a comment while it waits, and on the
 * trusted list; it is never written into the repository, which is public.
 */
import { createHash, randomBytes } from 'node:crypto';
import { kvPipeline } from './kv.ts';
import { readCookie } from './session.ts';

const READER_COOKIE = '__Secure-cw_reader';
/** As long as browsers keep any cookie; each comment starts it again. */
const COOKIE_DAYS = 400;
const TOKEN = /^[\w-]{43}$/;
const TRUSTED_KEY = 'cm:trusted';

/** A reader's fingerprint, as stored. */
export const READER_ID = /^[0-9a-f]{64}$/;

export interface TrustedReader {
  id: string;
  /** The name on the comment you trusted them from. */
  name: string;
  /** ISO time. */
  since: string;
}

/** Which browser this is: the mark it already carries, or a new one. Send `cookie` back either way. */
export function readerOf(request: Request): { id: string; cookie: string } {
  const kept = readCookie(request, READER_COOKIE);
  const token = kept && TOKEN.test(kept) ? kept : randomBytes(32).toString('base64url');
  return {
    id: createHash('sha256').update(token).digest('hex'),
    // Only ever sent with a comment, and never to a script on the page.
    cookie: `${READER_COOKIE}=${token}; Path=/api/comment; HttpOnly; Secure; SameSite=Strict; Max-Age=${COOKIE_DAYS * 86_400}`,
  };
}

export async function isTrusted(id: string): Promise<boolean> {
  if (!READER_ID.test(id)) return false;
  const [found] = await kvPipeline([['HGET', TRUSTED_KEY, id]]);
  return found != null;
}

export async function trust(id: string, name: string, now = new Date()): Promise<TrustedReader> {
  if (!READER_ID.test(id)) throw new Error('not a reader');
  const since = now.toISOString();
  await kvPipeline([['HSET', TRUSTED_KEY, id, JSON.stringify({ name, since })]]);
  return { id, name, since };
}

export async function untrust(id: string): Promise<void> {
  await kvPipeline([['HDEL', TRUSTED_KEY, id]]);
}

/** Everyone trusted, the latest first. */
export async function trustedReaders(): Promise<TrustedReader[]> {
  const [flat] = (await kvPipeline([['HGETALL', TRUSTED_KEY]])) as string[][];
  const out: TrustedReader[] = [];
  for (let i = 0; i < (flat ?? []).length; i += 2) {
    let who: { name?: unknown; since?: unknown } = {};
    // A damaged record still trusts that browser, so it has to be on the list to be taken off it.
    try { who = JSON.parse(flat[i + 1]) ?? {}; } catch { /* named below */ }
    out.push({ id: flat[i], name: String(who.name || 'Someone'), since: String(who.since ?? '') });
  }
  return out.sort((a, b) => b.since.localeCompare(a.since));
}
