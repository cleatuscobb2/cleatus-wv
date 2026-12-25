// A whole admin page: the heading, then its panels in one column. Every page under /admin starts here.
import type { ReactNode } from 'react';

export function Page({ title, lede, back, actions, narrow, children }: {
  title: ReactNode;
  /** One or two sentences under the heading: what this page is for. */
  lede?: ReactNode;
  /** A way back up, above the heading: `<a href="/admin/entries">All entries</a>`. */
  back?: ReactNode;
  /** Buttons that act on the whole page, beside the heading. */
  actions?: ReactNode;
  /** For pages that are one form or one list: keeps the column to a readable width. */
  narrow?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={narrow ? 'ad-page ad-page--narrow' : 'ad-page'}>
      <header className="ad-head">
        <div className="ad-head__text">
          {back ? <p className="ad-back">{back}</p> : null}
          <h1 className="ad-h1">{title}</h1>
          {lede ? <p className="ad-lede">{lede}</p> : null}
        </div>
        {actions ? <div className="ad-head__actions">{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}

/** A titled box. `count` is a number beside the title ("Waiting 3"); `actions` sit at the right of the head. */
export function Panel({ title, count, note, actions, id, className, as: Tag = 'section', children }: {
  title?: ReactNode;
  count?: ReactNode;
  note?: ReactNode;
  actions?: ReactNode;
  /** Names the panel for aria-labelledby; needed only when a page has to point at it. */
  id?: string;
  className?: string;
  as?: 'section' | 'div' | 'aside' | 'form' | 'fieldset';
  children?: ReactNode;
}) {
  const head = id ? `${id}-h` : undefined;
  return (
    <Tag className={className ? `ad-panel ${className}` : 'ad-panel'} id={id} aria-labelledby={title ? head : undefined}>
      {title || actions ? (
        <header className="ad-panel__head">
          {title ? <h2 id={head} className="ad-panel__title ui">{title}</h2> : null}
          {count !== undefined && count !== null ? <span className="ad-panel__count mono">{count}</span> : null}
          {actions ? <div className="ad-panel__actions">{actions}</div> : null}
        </header>
      ) : null}
      {note ? <p className="ad-note">{note}</p> : null}
      {children}
    </Tag>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="ad-empty">{children}</p>;
}
