// /admin — where to start, the newest entries, and what is still to do. Drawn on the server: nothing here needs script.
import { Badge, Banner, LinkButton, Page, Panel, Progress, Rows } from '../ui/index.ts';

export interface OverviewProps {
  hosted: boolean;
  /** Something just happened (signed out, link sent): said once, at the top. */
  message?: string;
  /** Local only: saved changes not yet published. */
  ahead: number | null;
  entryCount: number;
  latest: { trip: string; slug: string; title: string; when: string; draft: boolean }[];
  rows: { label: string; done: number; of: number | null; href: string | null; action: string }[];
}

export default function Overview({ hosted, message, ahead, entryCount, latest, rows }: OverviewProps) {
  return (
    <Page
      title="Overview"
      lede={hosted
        ? 'Everything here edits the site directly. Each save becomes one change in its history, and the live site updates a minute or two later.'
        : 'Everything here edits the files on this laptop and saves each batch as one git commit. Nothing reaches the live site until you publish.'}
    >
      {message ? <Banner>{message}</Banner> : null}
      {ahead ? (
        <Banner tone="warn">
          <span className="mono">{ahead}</span> saved {ahead === 1 ? 'change is' : 'changes are'} not yet published. <a href="/admin/curate#publish">Publish from the Tags page</a>
        </Banner>
      ) : null}

      <Panel className="ov-start">
        <div className="ad-row">
          <LinkButton href="/admin/new" variant="primary">Write a new entry</LinkButton>
          <LinkButton href="/admin/entries">Edit an entry</LinkButton>
          <LinkButton href="/admin/pictures/new">Add a picture</LinkButton>
        </div>
        <p className="ad-note ov-start__hint">A picture is one or a few photos with their story, for the map. It needs no trip.</p>
      </Panel>

      <div className="ad-two">
        {latest.length ? (
          <Panel title="Latest entries" actions={<a href="/admin/entries" className="ov-all">All <span className="mono">{entryCount}</span> entries</a>}>
            <Rows
              items={latest.map((e) => ({
                key: `${e.trip}/${e.slug}`,
                href: `/admin/entry/${e.trip}/${e.slug}`,
                title: <>{e.title}{e.draft ? <> <Badge tone="warn">Draft</Badge></> : null}</>,
                sub: <span className="mono">{e.when}</span>,
                end: 'Edit',
              }))}
            />
          </Panel>
        ) : null}

        <Panel title="Done and still to do">
          <ul className="ov-todo">
            {rows.map((r) => (
              <li key={r.label}>
                <span className="ov-todo__label">{r.label}</span>
                <span className="ov-todo__n mono">{r.done}{r.of != null ? ` / ${r.of}` : ''}</span>
                {r.href ? <a className="ov-todo__go" href={r.href}>{r.action}</a> : <span className="ov-todo__go ad-muted">{r.action}</span>}
                {r.of != null ? <span className="ov-todo__bar"><Progress done={r.done} of={r.of} /></span> : null}
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </Page>
  );
}
