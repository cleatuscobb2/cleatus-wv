/**
 * Readers' comments (ADMIN-PLAN.md §7b): public, and default-deny.
 *
 * A submission lands in a pending queue in Upstash and nowhere else. Nothing a
 * stranger writes reaches the site until one of you approves it in
 * /admin/comments — the two of you can be on a glacier for six weeks, and
 * anything that published on submission would sit there in public meanwhile.
 * Approval commits the comment as a JSON file beside the entry.
 *
 * The exceptions are a reader you have chosen to trust (./trusted.ts) and the two
 * of you, signed in: those are committed as they arrive.
 *
 * Any comment can be answered. A reply names the comment it is to, and is shown
 * under it (src/lib/threads.ts).
 *
 * What is published about a commenter: the name they typed and what they wrote.
 * No email or address is asked for. While a comment waits, it is kept with the
 * fingerprint of the browser that sent it, so that reader can be trusted.
 */
import { getCollection } from 'astro:content';
import { claimOnce, countHit, kvPipeline } from './kv.ts';
import { HOSTED, env } from './mode.ts';
import { sendMail } from './mail.ts';
import { ConflictError, getStore } from './store/index.ts';
import { COMMENT_PATH, type Author } from './store/types.ts';
import { isTrusted, trustedReaders } from './trusted.ts';

export const PENDING_KEY = 'cm:pending';
const MAX_PENDING = 300;
/** Room for a reader to comment on every entry of a trip in one sitting, or for a household sharing one address. */
const PER_IP_PER_HOUR = 30;
/**
 * Every comment published on its own updates the whole site, and Vercel's free plan allows 100
 * updates a day. Past this many, trusted comments wait like anyone's, so your own saves get through.
 */
const STRAIGHT_ON_PER_DAY = 40;
/** A person needs at least this long to read a page and write anything. */
const MIN_FILL_MS = 3000;

export const NAME_MAX = 60;
export const BODY_MAX = 4000;

export interface Pending {
  id: string;
  /** `trip/entry-slug` */
  entry: string;
  /** The id of the published comment it answers. */
  replyTo?: string;
  name: string;
  body: string;
  /** ISO time it was sent. */
  date: string;
  /** The browser it came from (./trusted.ts). Never published. Missing on comments from before 2026-12-29. */
  reader?: string;
}

/** `sent`: waiting for one of you. `live`: from someone trusted, so already on its way to the page. */
export type Outcome = 'sent' | 'live' | 'later' | 'invalid';

const clean = (s: unknown, max: number) =>
  String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, max + 1);

/** `20261102-031500-x7k2`: sortable, unique enough, nothing personal in it. */
function newId(now: Date) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15).toLowerCase();
  return `${stamp}-${Math.random().toString(36).slice(2, 6)}`;
}

/** Cloudflare Turnstile, when its secret is configured. */
async function humanCheck(token: string, ip: string): Promise<boolean> {
  const secret = env('TURNSTILE_SECRET_KEY');
  if (!secret) return true;
  if (!token) return false;
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret, response: token, ...(ip ? { remoteip: ip } : {}) }),
  }).catch(() => null);
  const out = (await res?.json().catch(() => null)) as { success?: boolean } | null;
  return !!out?.success;
}

/** One of the two of you, as a comment is signed. */
export interface Me { who: 'andy' | 'beth'; name: string }

/** A comment by one of you, on its way to the site. */
export interface Own extends Omit<Pending, 'reader'> { by: Me['who'] }

export interface Submission {
  entry: unknown;
  /** The id of the comment it answers, if it answers one. */
  replyTo?: unknown;
  name: unknown;
  body: unknown;
  /** Hidden field real people leave empty. */
  website: unknown;
  /** How long the page had been open (ms), by the reader's own clock alone: many run minutes off ours. Absent without JavaScript. */
  took: unknown;
  turnstile: unknown;
  ip: string;
  /** The browser it came from, as ./trusted.ts names it. */
  reader?: string;
}

/**
 * Queues a comment for approval, or publishes it if its reader is trusted. 'sent' for anything that looks like a bot too —
 * there is no point telling one what gave it away.
 */
export async function submit(s: Submission, now = new Date()): Promise<Outcome> {
  if (String(s.website ?? '').trim()) return 'sent';
  if (s.took && Number(s.took) < MIN_FILL_MS) return 'sent';

  const entry = String(s.entry ?? '');
  const name = clean(s.name, NAME_MAX);
  const body = clean(s.body, BODY_MAX);
  if (!/^[a-z0-9-]+\/[a-z0-9-]+$/.test(entry)) return 'invalid';
  if (!name || name.length > NAME_MAX || !body || body.length > BODY_MAX) return 'invalid';

  if (!(await isPublished(entry))) return 'invalid';

  if (!(await humanCheck(String(s.turnstile ?? ''), s.ip))) return 'invalid';
  if ((await countHit(`rl:comment:${s.ip}`, 3600)) > PER_IP_PER_HOUR) return 'later';

  // To a comment that has been taken down since, or was never there: the words still arrive, as a comment of their own.
  const to = s.replyTo ? (await getCollection('comments', ({ data }) => data.entry === entry)).find((c) => c.id.split('/').pop() === s.replyTo) : undefined;
  const p: Pending = {
    id: newId(now), entry, ...(to ? { replyTo: String(s.replyTo) } : {}), name, body, date: now.toISOString(), ...(s.reader ? { reader: s.reader } : {}),
  };
  const live = await goStraightOn(p);
  if (!live) {
    const [queued] = (await kvPipeline([['HLEN', PENDING_KEY]])) as number[];
    if (Number(queued) >= MAX_PENDING) return 'later';
    await kvPipeline([['HSET', PENDING_KEY, p.id, JSON.stringify(p)]]);
  }
  await notify(p, live, to?.data.name).catch((e) => console.error('[comments] notification failed:', (e as Error).message));
  return live ? 'live' : 'sent';
}

/**
 * Publishes a trusted reader's comment there and then. False if it has to wait after all: they
 * aren't trusted, there have been a lot today, or GitHub couldn't be reached. Only on the live
 * site: on the laptop a save is a commit in the working folder, which is never a reader's to make.
 */
async function goStraightOn(p: Pending): Promise<boolean> {
  if (!HOSTED || !p.reader || !(await isTrusted(p.reader))) return false;
  if ((await countHit('cm:straight-on', 86_400)) > STRAIGHT_ON_PER_DAY) return false;
  try {
    await commitComments([p], `Publish a trusted reader’s comment (${p.entry})`);
    return true;
  } catch (e) {
    console.error('[comments] a trusted comment could not be published, so it waits:', (e as Error).message);
    return false;
  }
}

/** Whether an entry (`trip/entry-slug`) is on the site. */
async function isPublished(entry: string) {
  const published = await getCollection('entries', ({ data }) => !data.draft);
  return published.some((e) => `${e.data.trip.id}/${e.id.split('/').pop()}` === entry);
}

/**
 * A comment or a reply by one of you, straight on the site: null if there is nothing in it, or it is
 * too long. `along` are waiting comments to publish in the same commit, so one can be let through and
 * answered at once. Throws a ConflictError when the comment it answers isn't there any more.
 */
export async function commentAs(
  me: Me, s: { entry: string; replyTo?: string; body: unknown }, author?: Author, along: Pending[] = [], now = new Date(),
): Promise<{ own: Own; commit: string | null; version: string } | null> {
  const body = clean(s.body, BODY_MAX);
  if (!body || body.length > BODY_MAX) return null;
  if (s.replyTo && !along.some((p) => p.id === s.replyTo && p.entry === s.entry)) {
    const path = commentPath({ entry: s.entry, id: s.replyTo });
    if (!COMMENT_PATH.test(path) || !(await getStore().list('src/content/comments', '.json')).includes(path)) throw new ConflictError([path]);
  } else if (!s.replyTo && !(await isPublished(s.entry))) return null;
  const own: Own = { id: newId(now), entry: s.entry, ...(s.replyTo ? { replyTo: s.replyTo } : {}), name: me.name, by: me.who, body, date: now.toISOString() };
  const did = s.replyTo ? 'replied to a comment' : 'commented';
  const result = await commitComments([...along, own], `${me.name} ${did} (${s.entry})`, author);
  return { own, commit: result.commit, version: result.versions[commentPath(own)] };
}

/** Puts comments on the site: one commit, one file each. Those from a trusted browser carry the badge. */
export async function commitComments(list: (Pending | Own)[], message: string, author?: Author) {
  const from = (p: Pending | Own) => ('reader' in p ? p.reader : undefined);
  const known = new Set(list.some(from) ? (await trustedReaders()).map((t) => t.id) : []);
  return getStore().write(
    list.map((p) => ({ path: commentPath(p), text: commentFile(p, known.has(from(p) ?? '')), baseVersion: null })),
    message, author,
  );
}

/** Puts the badge on comments already on the site, as long as none has changed since the page showed them. */
export async function badgeComments(list: { path: string; version: string }[], author?: Author) {
  const store = getStore();
  // Listing them first loads them all once, however many are to be read after.
  const there = new Set(await store.list('src/content/comments', '.json'));
  const gone = list.filter((c) => !there.has(c.path));
  if (gone.length) throw new ConflictError(gone.map((c) => c.path));
  const edits = await Promise.all(list.map(async ({ path, version }) => ({
    path, text: withBadge((await store.read(path)).text), baseVersion: version,
  })));
  return store.write(edits, `Give ${edits.length} ${edits.length === 1 ? 'comment' : 'comments'} the reader badge`, author);
}

/**
 * At most one email an hour of each kind, so a burst of comments is one nudge, not twenty, and a
 * trusted reader's chatter never hides that a stranger's comment is waiting.
 */
async function notify(p: Pending, live: boolean, answers?: string) {
  if (!(await claimOnce(live ? 'cm:notified:live' : 'cm:notified', 3600))) return;
  const to = (env('ADMIN_EMAILS') ?? '').split(',').map((e) => e.trim()).filter(Boolean);
  if (!to.length) return;
  const site = 'https://cleatusandthewestvirginian.com';
  await sendMail(to, live ? 'A new comment is on the site' : 'A comment is waiting for you', [
    `${p.name} ${answers ? `replied to ${answers}` : 'left a comment'} on ${site}/${p.entry}/ :`,
    '',
    p.body.length > 400 ? `${p.body.slice(0, 400)}…` : p.body,
    '',
    live
      ? `You trust this reader, so it is going on the site now. To take it down or stop trusting them: ${site}/admin/comments`
      : `Read it and publish or delete it at ${site}/admin/comments`,
    '(More may arrive this hour without another email.)',
  ].join('\n'));
}

export async function pending(): Promise<Pending[]> {
  const [flat] = (await kvPipeline([['HGETALL', PENDING_KEY]])) as string[][];
  const out: Pending[] = [];
  for (let i = 0; i < (flat ?? []).length; i += 2) {
    try { out.push(JSON.parse(flat[i + 1])); } catch { /* a damaged record: skip it */ }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export async function dropPending(ids: string[]) {
  if (ids.length) await kvPipeline([['HDEL', PENDING_KEY, ...ids]]);
}

/** Where an approved comment is committed. */
export const commentPath = (p: { entry: string; id: string }) => `src/content/comments/${p.entry}/${p.id}.json`;

/** The committed file: what the site shows, nothing more. */
export const commentFile = (p: Pending | Own, badge = false) => `${JSON.stringify({
  entry: p.entry, ...(p.replyTo ? { replyTo: p.replyTo } : {}),
  name: p.name, ...('by' in p ? { by: p.by } : {}),
  date: p.date, body: p.body, ...(badge ? { badge } : {}),
}, null, 2)}\n`;

/** A published comment's file with the badge on, and nothing else about it changed. */
export const withBadge = (text: string) => `${JSON.stringify({ ...JSON.parse(text), badge: true }, null, 2)}\n`;
