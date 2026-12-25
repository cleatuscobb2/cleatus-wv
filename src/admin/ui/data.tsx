// Ways to show numbers and lists: headline figures, ranked bars, rows you can open.
import type { ReactNode } from 'react';

const whole = new Intl.NumberFormat('en-US');

export interface StatItem {
  name: string;
  /** A quiet word after the name: "estimate". */
  sub?: string;
  value: ReactNode;
  /** The line under the figure. Give `dir` when it is a change, so up and down are coloured (and say so in the words too). */
  delta?: ReactNode;
  dir?: 'up' | 'down';
}

/** The big figures at the top of a page. Two to four read well; they wrap on a phone. */
export function Stats({ items }: { items: StatItem[] }) {
  return (
    <div className="ad-stats">
      {items.map((s) => (
        <div className="ad-stat" key={s.name}>
          <p className="ad-stat__name ui">{s.name}{s.sub ? <small>{s.sub}</small> : null}</p>
          <p className="ad-stat__figure">{s.value}</p>
          {s.delta ? <p className={s.dir ? `ad-stat__delta ad-stat__delta--${s.dir}` : 'ad-stat__delta'}>{s.delta}</p> : null}
        </div>
      ))}
    </div>
  );
}

export interface BarItem { key: string; label?: ReactNode; sub?: ReactNode; value: number }

/**
 * A ranked list: label and number over a thin bar. The largest row fills the track unless `max`
 * says what a full bar means.
 */
export function Bars({ rows, max, format = (n) => whole.format(n), empty = 'Nothing counted yet.' }: {
  rows: BarItem[]; max?: number; format?(n: number): string; empty?: string;
}) {
  if (!rows.length) return <p className="ad-empty">{empty}</p>;
  const top = max !== undefined && max > 0 ? max : Math.max(0, ...rows.map((r) => r.value));
  return (
    <ul className="ad-bars">
      {rows.map((r) => {
        const width = top > 0 ? Math.min(100, Math.max(0, (r.value / top) * 100)) : 0;
        return (
          <li key={r.key} className="ad-bars__row">
            <span className="ad-bars__text">
              <span className="ad-bars__label">{r.label ?? r.key}{r.sub ? <small>{r.sub}</small> : null}</span>
              <span className="ad-bars__n mono">{format(r.value)}</span>
            </span>
            <span className="ad-bars__track" aria-hidden="true"><span className="ad-bars__fill" style={{ width: `${width}%` }} /></span>
          </li>
        );
      })}
    </ul>
  );
}

export interface RowItem {
  key: string;
  /** Where the row goes. Without it the row is plain text. */
  href?: string;
  title: ReactNode;
  /** A second, quieter line: a date, a trip, a count. */
  sub?: ReactNode;
  /** At the right: what opening it does ("Edit"), or a fact. */
  end?: ReactNode;
}

/** A list where each line is something to open: entries, trips, pictures. */
export function Rows({ items, empty = 'Nothing here yet.' }: { items: RowItem[]; empty?: string }) {
  if (!items.length) return <p className="ad-empty">{empty}</p>;
  return (
    <ul className="ad-rows">
      {items.map((r) => {
        const inner = (
          <>
            <span className="ad-rows__main">
              <span className="ad-rows__title">{r.title}</span>
              {r.sub ? <span className="ad-rows__sub">{r.sub}</span> : null}
            </span>
            {r.end ? <span className={r.href ? 'ad-rows__end ad-rows__go ui' : 'ad-rows__end'}>{r.end}</span> : null}
          </>
        );
        return (
          <li key={r.key}>
            {r.href ? <a className="ad-rows__row" href={r.href}>{inner}</a> : <div className="ad-rows__row">{inner}</div>}
          </li>
        );
      })}
    </ul>
  );
}

export interface MediaItem {
  key: string;
  href?: string;
  /** The picture's address; null draws an empty frame saying `noThumb`. */
  thumb: string | null;
  noThumb?: string;
  title: ReactNode;
  /** A line of facts under the title: dates, counts. */
  meta?: ReactNode;
  /** Anything more: a summary, what is still to do. */
  children?: ReactNode;
  /** At the right on a wide screen: what opening it does ("Edit"). */
  end?: ReactNode;
}

/** Rows that lead with a picture: trips, pictures. */
export function MediaRows({ items, empty = 'Nothing here yet.' }: { items: MediaItem[]; empty?: ReactNode }) {
  if (!items.length) return <p className="ad-empty">{empty}</p>;
  return (
    <ul className="ad-media">
      {items.map((m) => {
        const inner = (
          <>
            <span className="ad-media__thumb">
              {m.thumb
                ? <img src={m.thumb} alt="" loading="lazy" decoding="async" />
                : <span className="ad-media__none">{m.noThumb ?? 'No picture'}</span>}
            </span>
            <span className="ad-media__body">
              <span className="ad-media__title">{m.title}</span>
              {m.meta ? <span className="ad-media__meta">{m.meta}</span> : null}
              {m.children}
            </span>
            {m.end ? <span className="ad-media__end ui" aria-hidden="true">{m.end}</span> : null}
          </>
        );
        return <li key={m.key}>{m.href ? <a className="ad-media__row" href={m.href}>{inner}</a> : <div className="ad-media__row">{inner}</div>}</li>;
      })}
    </ul>
  );
}

/** How far along something is, as a thin bar. Say the numbers in words beside it; the bar alone says nothing to a screen reader. */
export function Progress({ done, of }: { done: number; of: number }) {
  const pct = of > 0 ? Math.min(100, Math.max(0, (done / of) * 100)) : 0;
  return <span className="ad-progress" aria-hidden="true"><span style={{ width: `${pct}%` }} /></span>;
}
