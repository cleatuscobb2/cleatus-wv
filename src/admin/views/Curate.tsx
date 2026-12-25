/**
 * /admin/curate — a grid with a column per tag, so tagging is ticking down a column rather
 * than opening entries one at a time. Nothing is written until the review is confirmed, and
 * then the whole session is one commit. On the laptop, publishing is a separate step.
 *
 * There are over 300 rows of two dozen cells. Three things keep that quick on a phone: a row is drawn
 * again only when its own entry changes; filtering only hides rows; and the page arrives with
 * the first rows drawn, the rest following once it is awake.
 */
import { memo, startTransition, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, ChangeEvent } from 'react';
import {
  AdminError, Badge, Button, Check, Dialog, Field, Page, Panel, Select, Status, TextArea, TextInput, adminPost, reasonOf,
} from '../ui/index.ts';
import {
  NAMES, NO_FILTERS, authorsOf, conflictText, defaultMessage, describe, isDirty, matches, readSaving, readView, startOf, withTag,
  type AuthorKey, type CurateEntry, type Filters, type RowState, type Setting,
} from './curate-rows.ts';

export interface CurateProps {
  /** Signed in on the live site, where saving is publishing. */
  hosted: boolean;
  /** The whole vocabulary, in its own order. */
  tags: { id: string; label: string }[];
  trips: { id: string; short: string }[];
  entries: CurateEntry[];
}
type Tags = CurateProps['tags'];
type Edit = (i: number, change: (s: Setting) => Setting) => void;
type Note = { text: string; tone?: 'error' | 'good' };
type Git = { ahead: number; last: string };

/** How many rows come with the page. The grid shows about a dozen at once. */
const FIRST_ROWS = 40;
const BYLINES: AuthorKey[] = ['beth', 'andy', 'both'];

// Under `astro dev`, writing a content file makes Astro reload the page, sometimes before the
// save's answer arrives. The view (filters, scroll) and a "just saved" flag are kept across
// that reload, so it doesn't look like a reset.
const VIEW_KEY = 'cu-view';
const SAVING_KEY = 'cu-saving';
const kept = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* private window */ } },
  del: (k: string) => { try { sessionStorage.removeItem(k); } catch { /* private window */ } },
};

/** Everything in a row. Drawn again only when this entry's own setting changes. */
const Cells = memo(function Cells({ i, e, state: { orig, cur }, tags, onEdit }: {
  i: number; e: CurateEntry; state: RowState; tags: Tags; onEdit: Edit;
}) {
  const tick = (ev: ChangeEvent<HTMLInputElement>) => {
    const { value, checked } = ev.target;
    onEdit(i, (s) => withTag(s, value, checked));
  };
  return (
    <>
      <td className="cu-title">
        <div className="cu-title__in">
          <div className="cu-title__text">
            <span className="cu-title__name">
              <a href={`/${e.trip}/${e.slug}/`} target="_blank" rel="noopener" title={e.excerpt}>{e.title}</a>
              {e.draft ? <> <Badge tone="warn">Draft</Badge></> : null}
            </span>
            <span className="cu-meta readout">
              <span className="mono">{e.date}</span>
              {e.day != null ? <span className="mono">Day {e.day}</span> : null}
              <span className="cu-trip" title={e.tripShort}><span>{e.tripShort}</span></span>
              {isDirty({ orig, cur }) ? <span className="cu-unsaved ui">Unsaved</span> : null}
            </span>
          </div>
          <a className="cu-edit ui" href={`/admin/entry/${e.trip}/${e.slug}`} aria-label={`Edit: ${e.title}`}>Edit</a>
        </div>
      </td>
      <td className={orig.by !== cur.by ? 'cu-by is-changed' : 'cu-by'}>
        <select aria-label={`Byline: ${e.title}`} value={cur.by} onChange={(ev) => { const by = ev.target.value as AuthorKey; onEdit(i, (s) => ({ ...s, by })); }}>
          {BYLINES.map((k) => <option key={k} value={k}>{NAMES[k]}</option>)}
        </select>
      </td>
      {tags.map((t) => {
        const on = cur.tags.includes(t.id);
        return (
          <td key={t.id} className={orig.tags.includes(t.id) !== on ? 'cu-tag is-changed' : 'cu-tag'}>
            <input type="checkbox" value={t.id} aria-label={`${t.label}: ${e.title}`} checked={on} onChange={tick} />
          </td>
        );
      })}
      <td className={orig.cried !== cur.cried ? 'cu-tag cu-cried is-changed' : 'cu-tag cu-cried'}>
        <input type="checkbox" aria-label={`Beth cried: ${e.title}`} checked={cur.cried} onChange={(ev) => { const cried = ev.target.checked; onEdit(i, (s) => ({ ...s, cried })); }} />
      </td>
    </>
  );
});

/** The row itself: hiding one for a filter touches nothing inside it. */
const Row = memo(function Row({ hidden, ...cells }: {
  hidden: boolean; i: number; e: CurateEntry; state: RowState; tags: Tags; onEdit: Edit;
}) {
  return <tr hidden={hidden} className={isDirty(cells.state) ? 'is-dirty' : undefined}><Cells {...cells} /></tr>;
});

export default function Curate({ hosted, tags, trips, entries }: CurateProps) {
  const saveLabel = hosted ? 'Review & publish' : 'Review & save';
  const tagIds = useMemo(() => tags.map((t) => t.id), [tags]);

  const [rows, setRows] = useState<RowState[]>(() => entries.map(startOf));
  /** File versions that a save here has moved on from the ones the page came with. */
  const versions = useRef<Record<string, string>>({});
  const edit = useCallback<Edit>((i, change) => {
    setRows((all) => all.map((r, j) => (j === i ? { orig: r.orig, cur: change(r.cur) } : r)));
  }, []);

  const [filters, setFilters] = useState(NO_FILTERS);
  /** Worked out when a filter is changed, and deliberately not when an entry is: with "Untagged
   *  only" on, a row would vanish from under the finger the moment its first tag was ticked. */
  const [shown, setShown] = useState<boolean[] | null>(null);
  const applyFilters = (f: Filters) => {
    setFilters(f);
    setShown(entries.map((e, i) => matches(f, e, rows[i])));
  };
  const filter = (part: Partial<Filters>) => applyFilters({ ...filters, ...part });

  /** False until the browser has taken over: a tick made before then would not be counted. */
  const [ready, setReady] = useState(false);
  const [allRows, setAllRows] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const scrollTo = useRef(0);

  const [reviewing, setReviewing] = useState(false);
  const reviewOpen = useRef(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<Note>({ text: '' });
  const [canPublish, setCanPublish] = useState(false);
  const [publishing, setPublishing] = useState(false);

  const totals = useMemo(() => {
    const perTag = new Map<string, number>();
    let cried = 0, tagged = 0;
    for (const { cur } of rows) {
      for (const t of cur.tags) perTag.set(t, (perTag.get(t) ?? 0) + 1);
      if (cur.cried) cried++;
      if (cur.tags.length) tagged++;
    }
    return { perTag, cried, tagged };
  }, [rows]);
  const dirty = useMemo(() => entries.map((e, i) => ({ i, e, r: rows[i] })).filter(({ r }) => isDirty(r)), [entries, rows]);
  const nShown = shown ? shown.filter(Boolean).length : entries.length;

  /** How many saved commits the live site doesn't have yet. Always answers nothing on the live site itself. */
  async function refreshGit(): Promise<Git | null> {
    const g: Git | null = await fetch('/api/admin/git').then((r) => r.json()).catch(() => null);
    if (!g) return null;
    setCanPublish(!!g.ahead);
    if (g.ahead) setNote({ text: `${g.ahead} saved ${g.ahead === 1 ? 'commit is' : 'commits are'} not on the live site yet.` });
    return g;
  }

  // Once, on arrival: put back the view a reload interrupted, draw the rest of the rows, and
  // say what is waiting to be published.
  useEffect(() => {
    const view = readView(kept.get(VIEW_KEY), trips.map((t) => t.id));
    if (view) {
      applyFilters({ ...NO_FILTERS, trip: view.trip, by: view.by, untagged: view.untagged, q: view.q });
      scrollTo.current = view.scroll;
    }
    setReady(true);
    startTransition(() => setAllRows(true));
    void refreshGit().then((g) => {
      const saved = readSaving(kept.get(SAVING_KEY), Date.now());
      kept.del(SAVING_KEY);
      if (!saved || !g) return;
      setNote({ tone: 'good', text: `Saved on this laptop as ${saved.commit ?? g.last.split(' ')[0]}. ${g.ahead} not on the live site yet.` });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The scroll can only go back once there are rows enough to scroll through.
  useEffect(() => {
    if (!allRows) return;
    if (scrollTo.current && wrap.current) wrap.current.scrollTop = scrollTo.current;
    scrollTo.current = 0;
  }, [allRows]);

  useEffect(() => {
    const keep = () => {
      const { trip, by, untagged, q } = filters;
      kept.set(VIEW_KEY, JSON.stringify({ trip, by, untagged, q, scroll: scrollTo.current || wrap.current?.scrollTop || 0 }));
    };
    addEventListener('pagehide', keep);
    return () => removeEventListener('pagehide', keep);
  }, [filters]);

  const unsaved = dirty.length > 0;
  useEffect(() => {
    if (!unsaved) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const showReview = (open: boolean) => { reviewOpen.current = open; setReviewing(open); };
  function review() {
    setMessage(defaultMessage(tagIds, dirty));
    setError('');
    showReview(true);
  }

  async function save() {
    const sent = dirty;
    // Escape closes the review even while a save is on its way; its failure is then said on the page.
    const fail = (text: string) => { if (reviewOpen.current) setError(text); else setNote({ tone: 'error', text }); };
    setSaving(true);
    setError('');
    kept.set(SAVING_KEY, `${Date.now()}`);
    try {
      const out = await adminPost<{ commit?: string | null; versions?: Record<string, string> }>('/api/admin/curate', {
        message,
        changes: sent.map(({ e, r }) => ({
          path: e.path, version: versions.current[e.path] ?? e.version,
          tags: r.cur.tags, bethCried: r.cur.cried, authors: authorsOf(r.cur.by),
        })),
      });
      if (out.commit) kept.set(SAVING_KEY, `${Date.now()} ${out.commit}`);
      else kept.del(SAVING_KEY);
      Object.assign(versions.current, out.versions);
      const saved = new Map(sent.map(({ i, r }) => [i, r.cur]));
      setRows((all) => all.map((r, i) => { const s = saved.get(i); return s ? { orig: s, cur: r.cur } : r; }));
      showReview(false);
      setNote(!out.commit
        ? { text: 'Nothing needed saving.' }
        : { tone: 'good', text: hosted ? `Published as ${out.commit}. The live site updates in a minute or two.` : `Saved on this laptop as ${out.commit}.` });
      if (hosted) kept.del(SAVING_KEY); // no dev reload to survive
      await refreshGit();
    } catch (e) {
      kept.del(SAVING_KEY);
      fail(e instanceof AdminError && e.status === 409 ? conflictText(e.body.paths, entries) : `Nothing was saved: ${reasonOf(e)}`);
    } finally {
      setSaving(false);
    }
  }

  async function publish() {
    if (!confirm('Publish to the live site? It updates within a minute or two.')) return;
    setPublishing(true);
    try {
      const out = await adminPost<{ ok?: boolean; error?: string }>('/api/admin/git', undefined);
      if (!out.ok) { setNote({ tone: 'error', text: `Publish failed: ${out.error ?? 'something went wrong'}` }); return; }
      setNote({ tone: 'good', text: 'Published. The live site updates in a minute or two.' });
      setCanPublish(false);
    } catch (e) {
      setNote({ tone: 'error', text: `Publish failed: ${reasonOf(e)}` });
    } finally {
      setPublishing(false);
    }
  }

  return (
    <Page
      title="Tags & bylines"
      lede={(
        <>
          Tick down a column to tag. Hover a title to see how the entry opens; click it to read the whole thing,
          or <strong>Edit</strong> beside it to change its words and photos. Nothing is saved until you press <strong>{saveLabel}</strong>.
        </>
      )}
      actions={<p className="cu-stat"><span className="mono">{totals.tagged} / {entries.length}</span> tagged</p>}
    >
      {/* A form only so the browser doesn't put old ticks back on a reload: they would show, and not be counted. */}
      <form autoComplete="off" onSubmit={(e) => e.preventDefault()}>
      <fieldset className="ad-fieldset cu-set" role="none" disabled={!ready}>
        <Panel>
          <div className="cu-filters" role="group" aria-label="Filter entries">
            <Field label="Trip">
              <Select value={filters.trip} onChange={(e) => filter({ trip: e.target.value })}>
                <option value="">All trips</option>
                {trips.map((t) => <option key={t.id} value={t.id}>{t.short}</option>)}
              </Select>
            </Field>
            <Field label="By">
              <Select value={filters.by} onChange={(e) => filter({ by: e.target.value as Filters['by'] })}>
                <option value="">Anyone</option>
                {BYLINES.map((k) => <option key={k} value={k}>{NAMES[k]}</option>)}
              </Select>
            </Field>
            <Field label="Find" className="cu-find">
              <TextInput type="search" placeholder="title or opening words" value={filters.q} onChange={(e) => filter({ q: e.target.value })} />
            </Field>
            <Check label="Untagged only" checked={filters.untagged} onChange={(e) => filter({ untagged: e.target.checked })} />
            <Check label="Unsaved only" checked={filters.changed} onChange={(e) => filter({ changed: e.target.checked })} />
            <p className="cu-shown" aria-live="polite">
              {nShown === entries.length ? `${nShown} entries` : `showing ${nShown} of ${entries.length}`}
            </p>
          </div>
        </Panel>

        <div className="cu-wrap" ref={wrap} style={{ '--cu-tags': tags.length + 1 } as CSSProperties}>
          <table className="cu-table">
            <colgroup>
              <col /><col className="cu-w-by" />
              <col className="cu-w-tag" span={tags.length + 1} />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="cu-title">Entry</th>
                <th scope="col">By</th>
                {tags.map((t) => (
                  <th key={t.id} scope="col" className="cu-tag">
                    <span className="cu-vert">{t.label}</span>
                    <span className="cu-n mono">{totals.perTag.get(t.id) ?? 0}</span>
                  </th>
                ))}
                <th scope="col" className="cu-tag cu-cried">
                  <span className="cu-vert">Beth cried</span>
                  <span className="cu-n mono">{totals.cried}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {(allRows ? entries : entries.slice(0, FIRST_ROWS)).map((e, i) => (
                <Row key={e.path} hidden={shown ? !shown[i] : false} i={i} e={e} state={rows[i]} tags={tags} onEdit={edit} />
              ))}
            </tbody>
          </table>
        </div>
      </fieldset>
      </form>

      <div className="cu-foot" id="publish">
        <span className="cu-foot__n">
          {unsaved ? <><span className="mono">{dirty.length}</span> unsaved {dirty.length === 1 ? 'change' : 'changes'}</> : 'No unsaved changes'}
        </span>
        <Button variant="primary" disabled={!unsaved} onClick={review}>{saveLabel}</Button>
        <div className="cu-foot__note"><Status tone={note.tone}>{note.text}</Status></div>
        {canPublish ? <Button disabled={publishing} onClick={publish}>Publish to live site</Button> : null}
      </div>

      <Dialog
        open={reviewing}
        onClose={() => showReview(false)}
        title={`Save ${dirty.length} ${dirty.length === 1 ? 'change' : 'changes'}`}
        actions={(
          <>
            <Button onClick={() => showReview(false)}>Keep editing</Button>
            <Button variant="primary" disabled={saving} onClick={save}>{hosted ? 'Publish' : 'Save as one commit'}</Button>
          </>
        )}
      >
        {reviewing ? (
          <ul className="dlg-list">
            {dirty.map(({ e, r }) => (
              <li key={e.path}>
                <span className="dlg-title">{e.title}</span>
                <span className="dlg-diff readout">{describe(tagIds, r).map((d) => <span key={d}>{d}</span>)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        <Field label="Commit message">
          <TextArea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
        <p className="dlg-err" role="alert">{error}</p>
      </Dialog>
    </Page>
  );
}
