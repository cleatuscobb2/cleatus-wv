// /admin/readers: who is reading, counted by the site itself. The period is the page's address
// (?days=), so everything here is drawn on the server; script is only for the chart's tooltip.
import { useEffect, useRef, useState } from 'react';
import { Banner, Bars, Empty, Page, Panel, Segmented, Stats } from '../ui/index.ts';
import type { BarItem } from '../ui/index.ts';
import { axisTicks, counted, fmt, FOCUSABLE_DAYS, labelledDays, niceTop, rangeLabel, RANGES } from './readers-math.ts';
import type { ChangeLine, RowSet } from './readers-math.ts';

export interface DayPoint { day: string; short: string; long: string; views: number; visitors: number }
/** A ranked list with its words: `sub` is a trip's name or "you've been", `href` a public page. */
export interface NamedRows { rows: { key: string; label: string; value: number; sub?: string; href?: string }[]; max: number }
export interface ReadersData {
  views: number;
  visitors: number;
  countryCount: number;
  viewsChange: ChangeLine | null;
  visitorsChange: ChangeLine | null;
  /** The first day counted, in words, when counting began part-way through the period. */
  since: string | null;
  /** Set when the period is one day: that day beside the day before. */
  oneDay: { views: RowSet; visitors: RowSet } | null;
  days: DayPoint[];
  pages: NamedRows;
  countries: NamedRows;
  referrers: NamedRows;
  kinds: { title: string; list: RowSet }[];
}
export interface ReadersProps {
  period: number;
  /** Why the numbers couldn't be read. */
  failed: string | null;
  /** What to say when nothing was counted. */
  empty: string;
  /** Null when the numbers couldn't be read or nothing was counted. */
  data: ReadersData | null;
}

export default function Readers({ period, failed, empty, data }: ReadersProps) {
  return (
    <Page
      title="Readers"
      lede="Counted by the site itself — no cookies, no identifiers, and browsers that ask not to be tracked aren't counted. Days run midnight to midnight, California time."
    >
      <div className="rd-range">
        <Segmented label="Period" value={period} choices={RANGES.map((r) => ({ value: r, label: rangeLabel(r), href: `?days=${r}` }))} />
      </div>

      {failed !== null ? (
        <Banner tone="error">The numbers couldn't be read just now ({failed}). Try again in a minute.</Banner>
      ) : data ? (
        <Report period={period} data={data} />
      ) : (
        <Panel><Empty>{empty}</Empty></Panel>
      )}

      <Panel as="aside" title="What this can't tell you">
        <p className="rd-note">
          How often any one person comes back, or what one person read. That would need an
          identifier kept on each reader's device — and, for readers in Europe, a consent
          banner. Visitors are estimated a day at a time from a hash that changes daily, so
          the same person on two days counts twice in a range. That's the price of not
          tracking anyone.
        </p>
      </Panel>
    </Page>
  );
}

function Report({ period, data }: { period: number; data: ReadersData }) {
  return (
    <>
      <Panel>
        <Stats items={[
          { name: 'Page views', value: fmt(data.views), delta: data.viewsChange?.text, dir: data.viewsChange?.dir },
          { name: 'Visitors', sub: 'estimate', value: fmt(data.visitors), delta: data.visitorsChange?.text, dir: data.visitorsChange?.dir },
          { name: 'Countries', value: fmt(data.countryCount), delta: data.since ? <>counting since <span className="mono">{data.since}</span></> : null },
        ]} />
      </Panel>

      {data.oneDay ? (
        <Panel title="This day and the day before">
          <div className="rd-pair">
            <div>
              <h3 className="ad-h3">Page views</h3>
              <Bars {...data.oneDay.views} />
            </div>
            <div>
              <h3 className="ad-h3">Visitors (estimate)</h3>
              <Bars {...data.oneDay.visitors} />
            </div>
          </div>
        </Panel>
      ) : (
        <Panel title="Page views per day">
          <Columns days={data.days} period={period} />
          <DayTable days={data.days} />
        </Panel>
      )}

      <div className="ad-two">
        <Panel title="Most read"><Named list={data.pages} /></Panel>
        <Panel title="Where they are"><Named list={data.countries} /></Panel>
        <Panel title="How they arrived"><Named list={data.referrers} /></Panel>
        <Panel title="What they read on">
          {data.kinds.map((k) => (
            <div key={k.title} className="rd-kind">
              <h3 className="ad-h3">{k.title}</h3>
              <Bars {...k.list} />
            </div>
          ))}
        </Panel>
      </div>
    </>
  );
}

function Named({ list }: { list: NamedRows }) {
  const rows = list.rows.map((r): BarItem => ({
    key: r.key,
    value: r.value,
    sub: r.sub,
    label: r.href ? <a className="rd-link" href={r.href} target="_blank" rel="noopener">{r.label}</a> : r.label,
  }));
  return <Bars rows={rows} max={list.max} />;
}

/** One column a day. HTML, not a scaled SVG: the axis text stays readable at any width. */
function Columns({ days, period }: { days: DayPoint[]; period: number }) {
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const n = days.length;
  const top = niceTop(days.map((d) => d.views));
  const centre = (i: number) => ((i + 0.5) / n) * 100;
  const on = at === null ? null : days[at];

  // A finger leaves no "pointer left" worth acting on, so a tapped day stays until a tap elsewhere.
  const open = at !== null;
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setAt(null); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, [open]);

  return (
    <div
      ref={box} className="rd-chart" role="group"
      aria-label={`Page views per day, last ${period} days. Every value is also in the table below.`}
      onPointerLeave={(e) => { if (e.pointerType !== 'touch') setAt(null); }}
      onKeyDown={(e) => { if (e.key === 'Escape') setAt(null); }}
    >
      <div className="rd-plot">
        {axisTicks(top).map((t) => (
          <span key={t} className="rd-grid" style={{ bottom: `${(t / top) * 100}%` }}><span className="rd-tick mono">{fmt(t)}</span></span>
        ))}
        <div className="rd-cols">
          {days.map((d, i) => (
            <span
              key={d.day} className={i === at ? 'rd-hit is-on' : 'rd-hit'} role="img"
              tabIndex={n <= FOCUSABLE_DAYS ? 0 : undefined}
              aria-label={`${d.long}: ${counted(d.views, 'view')}, ${counted(d.visitors, 'visitor')}`}
              onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)}
            >
              <span className="rd-col" style={{ height: `${(d.views / top) * 100}%` }} />
            </span>
          ))}
        </div>
        <div className="rd-tip" role="status" hidden={!on} style={at === null ? undefined : { left: `clamp(2rem, ${centre(at)}%, calc(100% - 4.75rem))` }}>
          {on ? (
            <>
              <span className="rd-tip__day mono">{on.long}</span>
              <span><strong>{fmt(on.views)}</strong> {on.views === 1 ? 'view' : 'views'}</span>
              <span><strong>{fmt(on.visitors)}</strong> {on.visitors === 1 ? 'visitor' : 'visitors'}</span>
            </>
          ) : null}
        </div>
      </div>
      <div className="rd-xlabels" aria-hidden="true">
        {labelledDays(n).map((i) => {
          // Past a week the last column is narrower than its label, which would hang out of the panel.
          const end = i === n - 1 && n > 7;
          return <span key={i} className={end ? 'mono rd-xlabels__end' : 'mono'} style={end ? undefined : { left: `${centre(i)}%` }}>{days[i].short}</span>;
        })}
      </div>
    </div>
  );
}

function DayTable({ days }: { days: DayPoint[] }) {
  return (
    <details className="rd-table">
      <summary className="ui">Show as a table</summary>
      <table className="ad-table">
        <thead><tr><th scope="col">Day</th><th scope="col" className="is-n">Views</th><th scope="col" className="is-n">Visitors</th></tr></thead>
        <tbody>
          {[...days].reverse().map((d) => (
            <tr key={d.day}>
              <td><span className="mono">{d.long}</span></td>
              <td className="mono">{fmt(d.views)}</td>
              <td className="mono">{fmt(d.visitors)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}
