// /admin/comments: read what readers sent, then publish or delete it, or trust its reader so the next
// ones publish themselves. A reader's name and words are only ever drawn as text.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Badge, Banner, Button, Check, Empty, Field, Page, Panel, Status, TextArea, TextButton, adminPost, reasonOf } from '../ui/index.ts';
import { repliesUnder } from '../../lib/threads.ts';
import {
  KNOWN_ERRORS, badgeLabel, badgedNote, chosenIds, earlierThan, confirmBadge, confirmDelete, confirmLoseReply, confirmTakeDown, confirmTrust, confirmUntrust, labelFor, publishedNote, repliedNote, startOf, takenDownNote, trustedNote, untrustedNote,
} from './comments-view.ts';
import type { Unbadged } from './comments-view.ts';

interface CommentText {
  name: string;
  /** When it was sent, already written out. */
  when: string;
  /** `trip/entry-slug`, the entry's address on the site. */
  entry: string;
  /** The entry's title, or its address when it has none to show. */
  title: string;
  body: string;
  /** The comment it answers, when it is a reply: whose, and how it starts. */
  about?: { name: string; start: string };
}
export interface WaitingComment extends CommentText {
  id: string;
  /** The browser it came from; missing when it was sent before the site remembered browsers. */
  reader?: string;
}
export interface Trusted { id: string; name: string; since: string; /** The same as an ISO time. */ at: string }
export interface PublishedComment extends CommentText {
  path: string;
  version: string;
  archival: boolean;
  /** Its id, and that of the comment it answers. */
  id: string;
  replyTo?: string;
  /** Written by one of the two of you. */
  own: boolean;
}
interface Replied { commit: string | null; reply: { path: string; version: string; name: string; body: string } }

const API = '/api/admin/comments';

const idOf = (path: string) => path.slice(path.lastIndexOf('/') + 1).replace(/\.json$/, '');

/** The box a reply is written in, under the comment it answers. */
function ReplyBox({ name, hint, action, busy, body, onWrite, onSend, onCancel }: {
  name: string; hint?: string; action: string; busy: boolean; body: string;
  onWrite(body: string): void; onSend(): void; onCancel(): void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => box.current?.focus(), []);
  return (
    <form className="cm-reply" onSubmit={(e) => { e.preventDefault(); onSend(); }}>
      <Field label={`Reply to ${name}`} hint={hint}>
        <TextArea ref={box} rows={4} maxLength={4000} required value={body} onChange={(e) => onWrite(e.target.value)} />
      </Field>
      <span className="cm-acts">
        <Button type="submit" disabled={busy || !body.trim()}>{action}</Button>
        <TextButton disabled={busy} onClick={onCancel}>Cancel</TextButton>
      </span>
    </form>
  );
}

function Words({ c, href, archival, own }: { c: CommentText; href: string; archival?: boolean; own?: boolean }) {
  return (
    <div className="cm-main">
      <p className="cm-meta">
        <strong>{c.name}</strong>
        {own ? <Badge tone="good">Author</Badge> : null}
        <span className="readout cm-when">
          <span className="mono">{c.when}</span>
          {archival ? <span>from the old site</span> : null}
        </span>
        <span className="cm-on">on <a href={href} target="_blank" rel="noopener">{c.title}</a></span>
      </p>
      {c.about ? <p className="cm-about">In reply to {c.about.name}: “{c.about.start}”</p> : null}
      <p className="cm-body">{c.body}</p>
    </div>
  );
}

export default function Comments({ hosted, failed, waiting: first, trusted: known, unbadged: plain, published: live, publishedTotal }: {
  hosted: boolean;
  /** Why the waiting comments couldn't be read; empty when they could. */
  failed: string;
  waiting: WaitingComment[];
  trusted: Trusted[];
  /** Comments on the site without the badge, signed with the name of someone trusted or waiting. */
  unbadged: Unbadged[];
  /** The newest published ones; `publishedTotal` counts them all. */
  published: PublishedComment[];
  publishedTotal: number;
}) {
  const [waiting, setWaiting] = useState(first);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  const [trusted, setTrusted] = useState(known);
  const [unbadged, setUnbadged] = useState(plain);
  const [published, setPublished] = useState(live);
  const [sending, setSending] = useState(false);
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  /** The comment being answered: a waiting one's id, or a published one's path. */
  const [answering, setAnswering] = useState<string | null>(null);
  /** What is written so far, by the same key, so that answering another comment loses nothing. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** How a reply went, said on the card it was written on: the note above can be far off the screen. */
  const [went, setWent] = useState<{ key: string; tone: 'error' | 'good'; text: string } | null>(null);
  const [note, setNote] = useState<{ tone: 'error' | 'good'; text: ReactNode } | null>(null);

  // A box ticked before the page's script arrived is ticked on screen: count it.
  const boxes = useRef(new Map<string, HTMLInputElement>());
  useEffect(() => {
    const already = [...boxes.current].filter(([, box]) => box.checked).map(([id]) => id);
    if (already.length) setPicked((p) => new Set([...p, ...already]));
  }, []);

  const ids = chosenIds(waiting, picked);
  const good = (text: string) => setNote({ tone: 'good', text });
  const bad = (what: string, e: unknown) => setNote({ tone: 'error', text: `${what}: ${reasonOf(e, KNOWN_ERRORS)}` });

  const answer = (key: string | null) => { setWent(null); setAnswering(key); };
  const write = (key: string, body: string) => setDrafts((d) => ({ ...d, [key]: body }));
  const discard = (key: string) => { write(key, ''); answer(null); };
  /** Asks before cards go that have a reply started on them. */
  function mayGo(going: (WaitingComment | PublishedComment)[]) {
    const started = going.find((c) => drafts['path' in c ? c.path : c.id]?.trim());
    return !started || confirm(confirmLoseReply(started.name));
  }

  function pick(id: string, on: boolean) {
    setPicked((p) => {
      const next = new Set(p);
      if (on) next.add(id); else next.delete(id);
      return next;
    });
  }
  /** Takes the cards just dealt with off the list; anything ticked since stays ticked. */
  function drop(gone: string[]) {
    setWaiting((w) => w.filter((c) => !gone.includes(c.id)));
    setPicked((p) => new Set([...p].filter((id) => !gone.includes(id))));
  }

  async function publish() {
    if (!mayGo(waiting.filter((c) => ids.includes(c.id)))) return;
    setSending(true);
    try {
      const out = await adminPost<{ published: number; commit: string | null }>(API, { action: 'publish', ids });
      drop(ids);
      good(publishedNote(hosted, out.published, out.commit));
    } catch (e) { bad('Nothing was published', e); }
    setSending(false);
  }

  async function remove() {
    if (!mayGo(waiting.filter((c) => ids.includes(c.id))) || !confirm(confirmDelete(ids.length))) return;
    setSending(true);
    try {
      await adminPost(API, { action: 'delete', ids });
      drop(ids);
      good(`Deleted ${ids.length}.`);
    } catch (e) { bad('Nothing was deleted', e); }
    setSending(false);
  }

  async function trust(c: WaitingComment) {
    const theirs = waiting.filter((w) => w.reader === c.reader);
    if (!mayGo(theirs) || !confirm(confirmTrust(c.name, theirs.length))) return;
    setSending(true);
    try {
      const out = await adminPost<{ trusted: { id: string; name: string; since: string }; ids: string[]; commit: string | null }>(API, { action: 'trust', id: c.id });
      drop(out.ids);
      setTrusted((t) => [{ id: out.trusted.id, name: out.trusted.name, since: 'just now', at: out.trusted.since }, ...t.filter((x) => x.id !== out.trusted.id)]);
      good(trustedNote(hosted, out.trusted.name, out.ids.length, out.commit));
    } catch (e) { bad('Nothing was changed', e); }
    setSending(false);
  }

  /** Answers a published comment, or a waiting one, which goes on the site with the answer under it. */
  async function reply(c: WaitingComment | PublishedComment) {
    const waits = !('path' in c);
    const key = waits ? c.id : c.path;
    const body = drafts[key] ?? '';
    setWent(null);
    setSending(true);
    try {
      const out = await adminPost<Replied>(API, { action: 'reply', body, ...(waits ? { id: c.id } : { path: c.path }) });
      const { path, version, name, body: said } = out.reply;
      setPublished((p) => [{
        path, version, name, body: said, id: idOf(path), replyTo: c.id, own: true, archival: false,
        when: 'just now', entry: c.entry, title: c.title, about: { name: c.name, start: startOf(c.body) },
      }, ...p]);
      if (waits) drop([c.id]);
      discard(key);
      const text = repliedNote(hosted, c.name, out.commit, waits);
      if (waits) good(text); else setWent({ key, tone: 'good', text });
    } catch (e) { setWent({ key, tone: 'error', text: `The reply was not sent: ${reasonOf(e, KNOWN_ERRORS)}` }); }
    setSending(false);
  }

  async function badge(t: Trusted) {
    const theirs = earlierThan(t, unbadged);
    if (!confirm(confirmBadge(t.name, theirs.map((c) => c.on)))) return;
    setSending(true);
    try {
      const out = await adminPost<{ badged: number; commit: string | null; versions: Record<string, string> }>(API, {
        action: 'badge', comments: theirs.map(({ path, version }) => ({ path, version })),
      });
      setUnbadged((all) => all.filter((c) => !theirs.includes(c)));
      // Their files have changed, so "Take down" needs to know the new ones.
      setPublished((p) => p.map((c) => ({ ...c, version: out.versions[c.path] ?? c.version })));
      good(badgedNote(hosted, out.badged, out.commit));
    } catch (e) { bad('No badges were added', e); }
    setSending(false);
  }

  async function untrust(t: Trusted) {
    if (!confirm(confirmUntrust(t.name))) return;
    setSending(true);
    try {
      await adminPost(API, { action: 'untrust', reader: t.id });
      setTrusted((all) => all.filter((x) => x.id !== t.id));
      good(untrustedNote(t.name));
    } catch (e) { bad('Nothing was changed', e); }
    setSending(false);
  }

  /** How many to offer the badge beside this reader; once only, if two trusted browsers go by one name. */
  const earlier = (t: Trusted) => (trusted.find((x) => x.name === t.name) === t ? earlierThan(t, unbadged).length : 0);

  async function takeDown(c: PublishedComment) {
    const under = repliesUnder(c.id, published.filter((x) => x.entry === c.entry));
    if (!mayGo([c, ...under]) || !confirm(confirmTakeDown(under.length))) return;
    setRemoving((r) => new Set([...r, c.path]));
    try {
      const out = await adminPost<{ commit: string | null }>(API, {
        action: 'remove', path: c.path, version: c.version, replies: under.map(({ path, version }) => ({ path, version })),
      });
      const gone = new Set([c, ...under].map((x) => x.path));
      setPublished((p) => p.filter((x) => !gone.has(x.path)));
      setUnbadged((all) => all.filter((x) => !gone.has(x.path)));
      good(takenDownNote(out.commit, under.length));
    } catch (e) { bad('Not taken down', e); }
    setRemoving((r) => new Set([...r].filter((path) => path !== c.path)));
  }

  /** The box on the card being answered, and how it went. */
  const replyBox = (c: WaitingComment | PublishedComment, action: string, hint?: string) => {
    const key = 'path' in c ? c.path : c.id;
    return (
      <>
        {answering === key ? (
          <ReplyBox
            name={c.name} hint={hint} action={action} busy={sending} body={drafts[key] ?? ''}
            onWrite={(body) => write(key, body)} onSend={() => reply(c)} onCancel={() => discard(key)}
          />
        ) : null}
        {answering === key || went?.key === key ? (
          <div className="cm-went"><Status tone={went?.tone}>{went?.key === key ? went.text : null}</Status></div>
        ) : null}
      </>
    );
  };

  return (
    <Page
      narrow
      title="Comments"
      lede="What readers have sent. Nothing appears on the site until one of you publishes it, unless it comes from a reader you trust. No email addresses are collected."
    >
      {failed ? <Banner tone="warn">The waiting comments couldn't be read just now ({failed}).</Banner> : null}

      <Panel
        id="cm-wait"
        title="Waiting"
        count={waiting.length}
        // Stays once drawn, even when the last card goes, so the keyboard doesn't lose its place.
        actions={first.length > 0 ? (
          <>
            <Check
              label="Select all" autoComplete="off"
              checked={ids.length > 0 && ids.length === waiting.length}
              onChange={(e) => setPicked(new Set(e.target.checked ? waiting.map((c) => c.id) : []))}
            />
            <Button variant="primary" disabled={sending || !ids.length} onClick={publish}>{labelFor(hosted ? 'Publish' : 'Save', ids.length)}</Button>
            <Button variant="danger" disabled={sending || !ids.length} onClick={remove}>{labelFor('Delete', ids.length)}</Button>
          </>
        ) : undefined}
      >
        <Status tone={note?.tone}>{note?.text}</Status>
        {waiting.length === 0 ? <Empty>Nothing waiting.</Empty> : (
          <ul className="cm-list">
            {waiting.map((c) => (
              <li key={c.id} className={picked.has(c.id) ? 'cm-card cm-card--on' : 'cm-card'}>
                <label className="cm-pick">
                  <input
                    type="checkbox" autoComplete="off" aria-label={`Select the comment from ${c.name}`}
                    ref={(box) => { if (box) boxes.current.set(c.id, box); else boxes.current.delete(c.id); }}
                    checked={picked.has(c.id)} onChange={(e) => pick(c.id, e.target.checked)}
                  />
                </label>
                <Words c={c} href={`/${c.entry}/`} />
                {replyBox(c, hosted ? 'Publish with reply' : 'Save with reply', `${c.name}’s comment is published with your reply under it.`)}
                {answering === c.id ? null : (
                  <span className="cm-acts cm-under">
                    <Button small aria-label={`Reply to ${c.name}`} disabled={sending} onClick={() => answer(c.id)}>Reply</Button>
                    {c.reader && !trusted.some((t) => t.id === c.reader) ? (
                      <Button small aria-label={`Trust ${c.name}, who sent this`} disabled={sending} onClick={() => trust(c)}>Trust this reader</Button>
                    ) : null}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel id="cm-known" title="Trusted readers" count={trusted.length}>
        {trusted.length === 0 ? (
          <Empty>No one yet. Press “Trust this reader” on a waiting comment, and what they send next goes on the site by itself.</Empty>
        ) : (
          <>
            <p className="cm-note">What they send goes on the site by itself, from the phone or computer they used when you trusted them. On another one, their first comment waits for you. Their comments wear an “Honorary West Virginian” badge.</p>
            <ul className="cm-list">
              {trusted.map((t) => (
                <li key={t.id} className="cm-card cm-card--pub">
                  <p className="cm-meta"><strong>{t.name}</strong><span className="cm-when">since <span className="mono">{t.since}</span></span></p>
                  <span className="cm-acts">
                    {earlier(t) ? <Button aria-label={`${badgeLabel(earlier(t))} signed ${t.name}`} disabled={sending} onClick={() => badge(t)}>{badgeLabel(earlier(t))}</Button> : null}
                    <Button aria-label={`Stop trusting ${t.name}`} disabled={sending} onClick={() => untrust(t)}>Stop trusting</Button>
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </Panel>

      <Panel id="cm-pub" title="Published" count={publishedTotal - (live.length - published.length)}>
        {published.length === 0 ? <Empty>None yet.</Empty> : (
          <ul className="cm-list">
            {published.map((c) => (
              <li key={c.path} className="cm-card cm-card--pub">
                <Words c={c} href={`/${c.entry}/#comments`} archival={c.archival} own={c.own} />
                <span className="cm-acts">
                  <Button aria-label={`Reply to ${c.name}`} disabled={sending || answering === c.path} onClick={() => answer(c.path)}>Reply</Button>
                  <Button aria-label={`Take down the comment from ${c.name}`} disabled={removing.has(c.path)} onClick={() => takeDown(c)}>Take down</Button>
                </span>
                {replyBox(c, hosted ? 'Send reply' : 'Save reply')}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </Page>
  );
}
