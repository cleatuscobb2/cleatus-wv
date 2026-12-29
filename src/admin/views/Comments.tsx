// /admin/comments: read what readers sent, then publish or delete it, or trust its reader so the next
// ones publish themselves. A reader's name and words are only ever drawn as text.
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Banner, Button, Check, Empty, Page, Panel, Status, adminPost, reasonOf } from '../ui/index.ts';
import {
  CONFIRM_TAKE_DOWN, KNOWN_ERRORS, badgeLabel, badgedNote, chosenIds, earlierThan, confirmBadge, confirmDelete, confirmTrust, confirmUntrust, labelFor, publishedNote, takenDownNote, trustedNote, untrustedNote,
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
}
export interface WaitingComment extends CommentText {
  id: string;
  /** The browser it came from; missing when it was sent before the site remembered browsers. */
  reader?: string;
}
export interface Trusted { id: string; name: string; since: string; /** The same as an ISO time. */ at: string }
export interface PublishedComment extends CommentText { path: string; version: string; archival: boolean }

const API = '/api/admin/comments';

function Words({ c, href, archival }: { c: CommentText; href: string; archival?: boolean }) {
  return (
    <div className="cm-main">
      <p className="cm-meta">
        <strong>{c.name}</strong>
        <span className="readout cm-when">
          <span className="mono">{c.when}</span>
          {archival ? <span>from the old site</span> : null}
        </span>
        <span className="cm-on">on <a href={href} target="_blank" rel="noopener">{c.title}</a></span>
      </p>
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
    setSending(true);
    try {
      const out = await adminPost<{ published: number; commit: string | null }>(API, { action: 'publish', ids });
      drop(ids);
      good(publishedNote(hosted, out.published, out.commit));
    } catch (e) { bad('Nothing was published', e); }
    setSending(false);
  }

  async function remove() {
    if (!confirm(confirmDelete(ids.length))) return;
    setSending(true);
    try {
      await adminPost(API, { action: 'delete', ids });
      drop(ids);
      good(`Deleted ${ids.length}.`);
    } catch (e) { bad('Nothing was deleted', e); }
    setSending(false);
  }

  async function trust(c: WaitingComment) {
    if (!confirm(confirmTrust(c.name, waiting.filter((w) => w.reader === c.reader).length))) return;
    setSending(true);
    try {
      const out = await adminPost<{ trusted: { id: string; name: string; since: string }; ids: string[]; commit: string | null }>(API, { action: 'trust', id: c.id });
      drop(out.ids);
      setTrusted((t) => [{ id: out.trusted.id, name: out.trusted.name, since: 'just now', at: out.trusted.since }, ...t.filter((x) => x.id !== out.trusted.id)]);
      good(trustedNote(hosted, out.trusted.name, out.ids.length, out.commit));
    } catch (e) { bad('Nothing was changed', e); }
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
    if (!confirm(CONFIRM_TAKE_DOWN)) return;
    setRemoving((r) => new Set([...r, c.path]));
    try {
      const out = await adminPost<{ commit: string | null }>(API, { action: 'remove', path: c.path, version: c.version });
      setPublished((p) => p.filter((x) => x.path !== c.path));
      setUnbadged((all) => all.filter((x) => x.path !== c.path));
      good(takenDownNote(out.commit));
    } catch (e) { bad('Not taken down', e); }
    setRemoving((r) => new Set([...r].filter((path) => path !== c.path)));
  }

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
                {c.reader && !trusted.some((t) => t.id === c.reader) ? (
                  <Button small className="cm-trust" aria-label={`Trust ${c.name}, who sent this`} disabled={sending} onClick={() => trust(c)}>Trust this reader</Button>
                ) : null}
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
                <Words c={c} href={`/${c.entry}/#comments`} archival={c.archival} />
                <Button aria-label={`Take down the comment from ${c.name}`} disabled={removing.has(c.path)} onClick={() => takeDown(c)}>Take down</Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </Page>
  );
}
