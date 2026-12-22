// The headline numbers: views (narrowed by a selection), readers (always every reader),
// and a site-wide readout of visits, time, repeat visits and countries.
import { change, changeText, dur, fmt, pct } from '../format.ts';
import type { Change } from '../format.ts';
import { PERIODS } from '../selection.ts';
import type { Days } from '../selection.ts';
import { ScopeBadge } from '../ui/Panel.tsx';
import { useAnalytics } from '../store.tsx';
import { CountUp } from './CountUp.tsx';
import { seriesState } from '../trend/trend-math.ts';

function Delta({ c, days }: { c: Change; days: Days }) {
  const text = changeText(c, days);
  // Nothing before and nothing now: keep the line's height so the tile doesn't jump.
  if (!text) return <p className="an-kpi__delta" aria-hidden="true">{' '}</p>;
  return <p className={`an-kpi__delta an-kpi__delta--${c.dir} ui`}>{text}</p>;
}

export default function Kpis() {
  const { data, view, sel, label, retry, loading } = useAnalytics();
  if (!data) return null;
  // The period these numbers are for: after a failed period change it is still the old one.
  const shown = (data.days ?? []).length;
  const days = (PERIODS as readonly number[]).includes(shown) ? (shown as Days) : view.days;
  const s = view.sel;
  // A series left over from an earlier pick or period isn't this one's.
  const st = seriesState(s, sel, (data.days ?? []).length, loading);
  const series = 'series' in st ? st.series : null;

  const visits = (data.returning || 0) + (data.fresh || 0);
  const countries = (data.countries ?? []).filter((c) => c.key !== 'XX').length;

  let views;
  if (!s || series) {
    const now = (series ? series.views : data.views) || 0;
    const before = (series ? series.prevViews : data.prevViews) || 0;
    views = (
      <>
        <p className="an-kpi__figure"><CountUp value={now} /></p>
        <Delta c={change(now, before)} days={days} />
      </>
    );
  } else if ('error' in st) {
    views = (
      <div className="an-kpi__wait" role="alert">
        <p>{st.error}</p>
        <button type="button" className="an-btn ui" onClick={retry}>Try again</button>
      </div>
    );
  } else {
    views = <p className="an-kpi__wait">Reading the numbers for {label(s)}…</p>;
  }

  return (
    <section className="an-panel an-kpis" data-panel="views" aria-label="Headline numbers">
      <div className="an-kpis__row">
        <div className="an-kpi">
          <div className="an-kpi__head">
            <h2 className="an-kpi__name ui">Views</h2>
            <ScopeBadge id="views" />
          </div>
          {views}
        </div>
        <div className="an-kpi">
          <div className="an-kpi__head">
            <h2 className="an-kpi__name ui">Readers</h2>
            <span className="an-kpi__sub">estimated</span>
            <ScopeBadge id="readers" />
          </div>
          <p className="an-kpi__figure"><CountUp value={data.visitors || 0} /></p>
          <Delta c={change(data.visitors || 0, data.prevVisitors || 0)} days={days} />
        </div>
      </div>
      <div className="an-kpis__foot">
        <p className="readout an-kpis__readout">
          <span><b>{fmt(data.landings || 0)}</b> {data.landings === 1 ? 'visit' : 'visits'}</span>
          <span><b>{data.pagesPerVisit ? String(data.pagesPerVisit) : '–'}</b> pages per visit</span>
          <span><b>{dur(data.avgSecs || 0)}</b> average time on a page</span>
          <span><b>{visits ? `${pct(data.returning || 0, visits)}%` : '–'}</b> coming back</span>
          <span><b>{fmt(countries)}</b> {countries === 1 ? 'country' : 'countries'}</span>
        </p>
        <ScopeBadge id="readers" />
      </div>
    </section>
  );
}
