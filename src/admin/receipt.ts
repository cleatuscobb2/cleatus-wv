/**
 * Receipts for uploaded video files: the server's own signed note of what it checked.
 *
 * A video arrives over several requests and is saved in another, and a hosted function
 * remembers nothing between them. So each upload is answered with what the server found (its
 * kind, its size, how long it runs), signed with HMAC-SHA256 as the session cookie is. The
 * page hands the note back with the save, and the save believes the note, never the page.
 *
 * The key is SESSION_SECRET, or on the laptop, where there is none, one made up when the
 * server starts: restart it half-way through and the video has to be added again.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from './mode.ts';
import { STAGE_TOKEN } from './store/types.ts';
import type { Mp4Facts } from './mp4.ts';

export type Receipt =
  /** The light clip, or a part of a full video after its first. */
  | { kind: 'clip' | 'rest'; token: string; bytes: number }
  /** The first part, with what the file says about itself. */
  | ({ kind: 'first'; token: string; bytes: number } & Mp4Facts);

/** Signed ahead of the claim, so a receipt can never pass for a session cookie or a sign-in link, nor they for it. */
const PURPOSE = 'video-receipt:';

const spare = randomBytes(32);
const mac = (body: string) => createHmac('sha256', env('SESSION_SECRET') ?? spare).update(PURPOSE + body).digest();

export function signReceipt(r: Receipt): string {
  const body = Buffer.from(JSON.stringify(r)).toString('base64url');
  return `${body}.${mac(body).toString('base64url')}`;
}

/** What a receipt says, or null when this server didn't write it. */
export function readReceipt(receipt: unknown): Receipt | null {
  if (typeof receipt !== 'string' || receipt.length > 1024) return null;
  const parts = receipt.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const want = mac(body);
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;

  let r: Receipt;
  try { r = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Receipt; } catch { return null; }
  const count = (n: unknown) => Number.isSafeInteger(n) && (n as number) > 0;
  if (!r || !STAGE_TOKEN.test(r.token) || !count(r.bytes)) return null;
  if (r.kind === 'clip' || r.kind === 'rest') return r;
  if (r.kind !== 'first' || !count(r.total) || !(r.secs > 0) || typeof r.sound !== 'boolean') return null;
  return r;
}
