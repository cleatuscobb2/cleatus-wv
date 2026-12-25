// /admin/trips — every trip and what each still needs. Drawn on the server from the content itself.
import { MediaRows, Page, Panel } from '../ui/index.ts';

export interface TripRow {
  id: string;
  title: string;
  /** "2 Feb 2024 – 9 Feb 2024", already written out. */
  dates: string;
  entries: number;
  summary: string;
  /** The hero photograph's address, when it has one that is a picture. */
  hero: string | null;
  /** What is still waiting for one of them, in words. */
  todo: string[];
}

export default function Trips({ trips }: { trips: TripRow[] }) {
  const done = trips.filter((t) => !t.todo.length).length;
  return (
    <Page
      title="Trips"
      lede="Each trip's summary, hero photograph, dates and countries. Anything still listed under a trip is waiting for one of you."
      actions={<p className="tv-stat"><span className="mono">{done} / {trips.length}</span> done</p>}
    >
      <p className="ad-note tv-new">
        A new trip starts with its first entry: <a href="/admin/new">New entry</a>, then <strong>+ New trip…</strong> at
        the bottom of the Trip list. To change something already written, open it from <a href="/admin/entries">Entries</a>.
      </p>
      <Panel>
        <MediaRows
          empty="No trips yet."
          items={trips.map((t) => ({
            key: t.id,
            href: `/admin/trips/${t.id}`,
            thumb: t.hero,
            noThumb: 'No hero',
            title: t.title,
            meta: (
              <span className="readout">
                <span className="mono">{t.dates}</span>
                <span><span className="mono">{t.entries}</span> {t.entries === 1 ? 'entry' : 'entries'}</span>
              </span>
            ),
            children: (
              <>
                {t.summary ? <span className="ad-media__text">{t.summary}</span> : null}
                {t.todo.length
                  ? <ul className="ad-todo">{t.todo.map((x) => <li key={x}>{x}</li>)}</ul>
                  : <span className="ad-ok"><span aria-hidden="true">✓ </span>Nothing outstanding</span>}
              </>
            ),
            end: 'Edit',
          }))}
        />
      </Panel>
    </Page>
  );
}
