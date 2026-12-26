/**
 * Receipts for uploaded photographs and video files: the server's own signed note of what it
 * checked.
 *
 * An upload arrives in one request and is saved in another, and a hosted function remembers
 * nothing between them. So each upload is answered with what the server found (its kind, its
 * size, how long it runs), signed with HMAC-SHA256. The page hands the note back with the
 * save, and the save believes the note, never the page.
 *
 * The kind matters most. The middle of a video can't be looked into, so it is held on trust to
 * be joined to its other parts and checked then. Only a `photo` was cleaned (jpeg.ts), and only
 * a `photo` may be saved as one: these files are public, and an original says where it was taken.
 *
 * The key is made from SESSION_SECRET but is not SESSION_SECRET, which signs the session cookie
 * and the sign-in links: neither key can be worked out from what the other has signed. On the
 * laptop, where there is no secret, one is made up when the server starts: restart it half-way
 * through and what was uploaded has to be added again.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { env } from './mode.ts';
import { STAGE_TOKEN } from './store/types.ts';
import type { Mp4Facts } from './mp4.ts';

export type Receipt =
  /** A photograph, cleaned of everything but the picture. */
  | { kind: 'photo'; token: string; bytes: number; w: number; h: number }
  /** The light clip, or a part of a full video after its first. */
  | { kind: 'clip' | 'rest'; token: string; bytes: number }
  /** The first part, with what the file says about itself. */
  | ({ kind: 'first'; token: string; bytes: number } & Mp4Facts);

/**
 * Signed ahead of the claim, to say what the signature is for. What keeps receipts and sessions
 * apart is the key: this alone would leave one key signing both, told apart only by how each is spelt.
 */
const PURPOSE = 'upload-receipt:';

/** Kept outside this file's own memory: `astro dev` may load the file afresh while a page still holds receipts. */
const SPARE = Symbol.for('cleatus-admin-receipt-key');
const spare = (): Buffer => ((globalThis as { [SPARE]?: Buffer })[SPARE] ??= randomBytes(32));
const key = () => createHmac('sha256', env('SESSION_SECRET') ?? spare()).update('upload-receipt-key').digest();
const mac = (body: string) => createHmac('sha256', key()).update(PURPOSE + body).digest();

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
  if (r.kind === 'photo') return count(r.w) && count(r.h) ? r : null;
  if (r.kind === 'clip' || r.kind === 'rest') return r;
  if (r.kind !== 'first' || !count(r.total) || !(r.secs > 0) || typeof r.sound !== 'boolean') return null;
  return r;
}

/** The store's token for a photograph, from its receipt. Null for anything this server didn't clean and sign for as one. */
export function photoToken(receipt: unknown): string | null {
  const r = readReceipt(receipt);
  return r?.kind === 'photo' ? r.token : null;
}
