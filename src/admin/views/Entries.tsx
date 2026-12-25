// /admin/entries: find an entry, open its editor. What a search shows is worked out in entries-view.ts.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode, Ref } from 'react';
import { Badge, Empty, Field, LinkButton, Page, Panel, Rows, Select, TextButton, TextInput } from '../ui/index.ts';
import { NO_SEARCH, addressOf, searchFrom, select, type EntryGroup, type EntryItem, type Search } from './entries-view.ts';

/** The kit's Check, with a ref: the page reads the box once when its script arrives. */
function Tick({ label, checked, onChange, ref }: {
  label: ReactNode; checked: boolean; onChange(on: boolean): void; ref: Ref<HTMLInputElement>;
}) {
  return (
    <label className="ad-check">
      <input ref={ref} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function Facts({ e }: { e: EntryItem }) {
  return (
    <span className="readout">
      <span className="mono">{e.date}</span>
      {e.day !== null ? <span className="mono">Day {e.day}</span> : null}
      {e.by ? <span>{e.by}</span> : null}
      {e.place ? <span>{e.pinned ? <span aria-hidden="true">📍 </span> : null}{e.place}{e.pinned ? null : ' (no position)'}</span> : null}
      {e.draft ? <Badge tone="warn">Draft, not on the site</Badge> : null}
    </span>
  );
}

export default function Entries({ groups }: { groups: EntryGroup[] }) {
  const [search, setSearch] = useState<Search>(NO_SEARCH);
  /** False until the address has been read; before that, writing to it would wipe the search it holds. */
  const [ready, setReady] = useState(false);
  const text = useRef<HTMLInputElement>(null);
  const trip = useRef<HTMLSelectElement>(null);
  const drafts = useRef<HTMLInputElement>(null);
  const nopin = useRef<HTMLInputElement>(null);
  const change = (part: Partial<Search>) => setSearch((s) => ({ ...s, ...part }));

  const all = useMemo(() => groups.flatMap((g) => g.entries), [groups]);
  const nDrafts = all.filter((e) => e.draft).length;
  const nUnpinned = all.filter((e) => !e.pinned).length;
  const shown = useMemo(() => select(groups, search), [groups, search]);

  // The server draws the whole list; the search in the address is applied once the page is live.
  useEffect(() => {
    const typed: Search = {
      text: text.current?.value ?? '',
      trip: trip.current?.value ?? '',
      drafts: !!drafts.current?.checked,
      nopin: !!nopin.current?.checked,
    };
    setSearch(searchFrom(location.search, typed, groups));
    setReady(true);
  }, [groups]);

  // Keep the view in the address, so Back from an editor returns to it.
  useEffect(() => {
    if (!ready) return;
    try {
      history.replaceState(history.state, '', addressOf(location.pathname, search, location.hash));
    } catch {
      // Safari refuses more than 100 of these in 30 seconds. The list is still right; only the address lags.
    }
  }, [ready, search]);

  return (
    <Page
      narrow
      title="Entries"
      lede="Everything you've written, newest first. Choose one to change its words, photos, tags or place. A pin marks the ones already on the map."
      actions={<LinkButton href="/admin/new" variant="primary">Write a new entry</LinkButton>}
    >
      <Panel>
        <div className="el-filters" role="group" aria-label="Find an entry">
          <Field label="Find" className="el-find">
            <TextInput
              ref={text} type="search" placeholder="A title, or words it opens with" autoComplete="off"
              value={search.text} onChange={(e) => change({ text: e.target.value })}
            />
          </Field>
          <Field label="Trip" className="el-trip">
            <Select ref={trip} value={search.trip} onChange={(e) => change({ trip: e.target.value })}>
              <option value="">All trips</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.short}</option>)}
            </Select>
          </Field>
          <div className="el-ticks">
            {nDrafts > 0 ? <Tick ref={drafts} label={`Drafts only (${nDrafts})`} checked={search.drafts} onChange={(on) => change({ drafts: on })} /> : null}
            {nUnpinned > 0 ? <Tick ref={nopin} label={`Not on the map (${nUnpinned})`} checked={search.nopin} onChange={(on) => change({ nopin: on })} /> : null}
            <span className="mono el-shown" aria-live="polite">{shown.tally}</span>
          </div>
        </div>
        {shown.total === 0 ? <Empty>Nothing written yet. Start with <a href="/admin/new">Write a new entry</a>.</Empty> : null}
        {shown.total > 0 && shown.visible === 0 ? (
          <Empty>
            No entry matches that.{' '}
            <TextButton className="el-clear" onClick={() => { setSearch(NO_SEARCH); text.current?.focus(); }}>Show them all</TextButton>
          </Empty>
        ) : null}
      </Panel>

      {/* Other pages link to #trip-<id>: the ids are in the server's HTML, so the anchor works before any script. */}
      {shown.groups.map((g) => (
        <Panel
          key={g.id}
          id={`trip-${g.id}`}
          className="el-group"
          title={g.title}
          actions={g.known ? <a className="el-edit" href={`/admin/trips/${g.id}`}>Edit the trip</a> : undefined}
          note={(
            <span className="readout">
              {g.dates ? <span className="mono">{g.dates}</span> : null}
              <span className="mono">{g.tally}</span>
            </span>
          )}
        >
          <Rows items={g.entries.map((e) => ({
            key: e.slug,
            href: `/admin/entry/${g.id}/${e.slug}`,
            title: e.title,
            sub: <Facts e={e} />,
            end: 'Edit',
          }))} />
        </Panel>
      ))}
    </Page>
  );
}
