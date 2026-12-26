// /admin/pictures — every picture, newest first, each opening its editor. Drawn on the server.
import { Badge, LinkButton, MediaRows, Page, Panel } from '../ui/index.ts';

export type PictureRow =
  | {
      slug: string; error: null;
      title: string; when: string; place: string | null; thumb: string | null;
      /** Photographs, and videos apart from them. */
      photos: number; videos: number; updates: number; draft: boolean;
    }
  /** A file that no longer reads as a picture: listed with what's wrong, so it can't quietly vanish. */
  | { slug: string; error: string };

const count = (n: number, one: string, many: string) => <><span className="mono">{n}</span> {n === 1 ? one : many}</>;

export default function Pictures({ rows }: { rows: PictureRow[] }) {
  return (
    <Page
      narrow
      title="Pictures"
      lede="Single photographs with a story, whether or not they belong to a trip. Open one to change it, add more photos, or add a dated update."
      actions={<LinkButton href="/admin/pictures/new" variant="primary">New picture</LinkButton>}
    >
      <Panel>
        <MediaRows
          empty={<>No pictures yet. Start the first one with <a href="/admin/pictures/new">New picture</a>.</>}
          items={rows.map((r) => r.error === null ? {
            key: r.slug,
            href: `/admin/pictures/${r.slug}`,
            thumb: r.thumb,
            noThumb: 'No photo',
            title: r.title,
            meta: (
              <span className="readout">
                <span className="mono">{r.when}</span>
                {r.place ? <span>{r.place}</span> : null}
                <span>
                  {r.photos || !r.videos ? count(r.photos, 'photo', 'photos') : null}
                  {r.photos && r.videos ? ', ' : null}
                  {r.videos ? count(r.videos, 'video', 'videos') : null}
                </span>
                <span>{count(r.updates, 'update', 'updates')}</span>
              </span>
            ),
            children: r.draft ? <Badge tone="warn">Draft, not on the site</Badge> : null,
            end: 'Edit',
          } : {
            key: r.slug,
            thumb: null,
            noThumb: 'Unreadable',
            title: <span className="mono">{`src/content/pictures/${r.slug}.mdx`}</span>,
            children: <span className="ad-bad">This file can't be read as a picture ({r.error}). Fix it by hand, then reload.</span>,
          })}
        />
      </Panel>
    </Page>
  );
}
