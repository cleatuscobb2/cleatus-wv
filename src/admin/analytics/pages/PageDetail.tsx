// One page, while it is selected: its facts, what gets clicked, how far and how long they read,
// and the click map. Its countries and sources stay in the globe and Sources panels.
import { useEffect, useRef, useState } from 'react';
import { Panel } from '../ui/Panel.tsx';
import { Bars } from '../ui/Bars.tsx';
import { useAnalytics } from '../store.tsx';
import { useReducedMotion } from '../ui/hooks.ts';
import { dur, fmt, inPeriod } from '../format.ts';
import { validSelection } from '../selection.ts';
import { KIND_LABEL, defaultDevice } from './clickmap.ts';
import { COLUMNS } from './pages-table.ts';
import type { Device } from './clickmap.ts';
import { ClickMap, DEVICE_LABEL, deviceNoun } from './ClickMap.tsx';

// The table columns not already a fact here (or the depth section): Total time, Left site, Landed, Clicks.
const MORE = COLUMNS.filter((c) => c.key === 'total' || c.key === 'left' || c.key === 'landed' || c.key === 'clicks');
const STAY: [number, string][] = [[10, '10 seconds'], [30, '30 seconds'], [60, '1 minute'], [180, '3 minutes'], [600, '10 minutes']];

export default function PageDetail() {
  const { data, view, sel, titleOf } = useAnalytics();
  const path = view.sel?.kind === 'page' ? view.sel.key : null;
  const title = path ? titleOf(path) : 'Page';
  // What the store holds may still belong to an earlier pick: use it only when it is this page's.
  const mine = !!path && sel.for?.kind === 'page' && sel.for.key === path;
  const page = mine && sel.page?.path === path ? sel.page : null;
  const row = path ? data?.pages.find((p) => p.path === path) : undefined;

  // The device follows the page: each newly loaded page opens on its busiest screen.
  // A screen picked by hand holds only for the page it was picked on.
  const [chosen, setChosen] = useState<{ path: string; device: Device } | null>(null);
  const device: Device = page ? (chosen?.path === page.path ? chosen.device : defaultDevice(page.heat)) : 'phone';
  const setDevice = (d: Device) => { if (page) setChosen({ path: page.path, device: d }); };

  // A pick made anywhere brings the detail into view when it isn't already.
  const mark = useRef<HTMLSpanElement>(null);
  const reduced = useReducedMotion();
  // It looks once on the pick and once more when the detail arrives, because the panel
  // grows then and a smooth scroll already under way can stop short.
  const arrived = !!page;
  // The panels above change height when the pick's numbers arrive too (the globe's lists, the
  // trend), so a scroll this pick started is aimed again once things settle, if it ended off target.
  const scrolledFor = useRef<string | null>(null);
  useEffect(() => {
    const panel = mark.current?.closest('section');
    if (!path || !panel) return;
    const go = (smooth: boolean) => panel.scrollIntoView({ block: 'start', behavior: smooth && !reduced ? 'smooth' : 'auto' });
    const top = panel.getBoundingClientRect().top;
    if (top < 0 || top > innerHeight) { go(true); scrolledFor.current = path; }
    if (!arrived || scrolledFor.current !== path) return;
    const check = setTimeout(() => {
      const t = panel.getBoundingClientRect().top;
      const margin = parseFloat(getComputedStyle(panel).scrollMarginTop) || 0;
      // Only a near miss is corrected: a reader who has scrolled on is left where they are.
      if (Math.abs(t - margin) > 8 && Math.abs(t - margin) < 240) go(false);
      scrolledFor.current = null;
    }, 900);
    return () => clearTimeout(check);
    // Only a change of page (or its arrival) scrolls, not a change of motion setting.
  }, [path, arrived]);

  // Only this page's own series, for this period, counts; an earlier pick's may still be in the store.
  const series = mine && sel.series && sel.series.kind === 'page' && sel.series.key === path
    && sel.series.days.length === (data?.days.length ?? -1) ? sel.series : null;
  const views = series ? series.views : page ? page.views : row?.views ?? 0;
  const clicksOn = page ? (page.heat?.[device] ?? []).reduce((s, c) => s + c.n, 0) : 0;

  let body;
  if (!path) body = null;
  else if (mine && sel.error && !page) body = <p className="an-empty" role="alert">{sel.error}</p>;
  else if (!page) body = <p className="an-empty">Reading the numbers…</p>;
  else if (!views && !page.views) body = <p className="an-empty">Nothing counted for this page {inPeriod(view.days)}.</p>;
  else {
    const targets = page.targets.slice(0, 12).map((t) => ({
      key: `${t.kind}|${t.label}`, value: t.value,
      label: t.kind === 'link' ? titleOf(t.label) : t.label || KIND_LABEL[t.kind] || t.kind,
      sub: KIND_LABEL[t.kind],
    }));
    const measured = !!row?.measured;
    body = (
      <>
        <dl className="an-facts">
          <div><dt className="ui">Views</dt><dd className="mono">{fmt(views)}</dd></div>
          <div><dt className="ui">Average time</dt><dd className="mono">{dur(row?.avgSecs ?? 0)}</dd></div>
          <div><dt className="ui">Clicks on {deviceNoun(device)}</dt><dd className="mono">{fmt(clicksOn)}</dd></div>
          <div><dt className="ui">Dead clicks</dt><dd className="mono">{fmt(row?.dead ?? 0)}</dd></div>
          <div><dt className="ui">Rapid repeat clicks</dt><dd className="mono">{fmt(row?.rage ?? 0)}</dd></div>
          {/* The table's other columns, so a phone (which shows three of them) reaches every figure here. */}
          {row ? MORE.map((c) => (
            <div key={c.key}><dt className="ui" title={c.title}>{c.label}</dt><dd className="mono">{c.show(row)}</dd></div>
          )) : null}
        </dl>
        <ClickMap path={path} title={title} heat={page.heat} depth={measured && row ? row.depth : null}
          device={device} onDevice={setDevice} />
        <div className="an-detail__sections">
          <section className="an-detail__section" aria-labelledby="an-h-detail-clicked">
            <h3 id="an-h-detail-clicked" className="an-detail__h ui">What gets clicked</h3>
            <Bars rows={targets} empty="No clicks counted yet." />
          </section>
          {measured && row ? (
            <>
              <section className="an-detail__section" aria-labelledby="an-h-detail-depth">
                <h3 id="an-h-detail-depth" className="an-detail__h ui">How far they read</h3>
                <Bars unit="%" max={100} rows={[25, 50, 75, 90, 100].map((b) => ({ key: String(b), value: row.depth[b] ?? 0, label: `${b}% of the page` }))} />
              </section>
              <section className="an-detail__section" aria-labelledby="an-h-detail-stay">
                <h3 id="an-h-detail-stay" className="an-detail__h ui">How long they stayed</h3>
                <Bars unit="%" max={100} rows={STAY.map(([b, l]) => ({ key: String(b), value: row.stay[b] ?? 0, label: `${l} or more` }))} />
              </section>
            </>
          ) : null}
          <section className="an-detail__section" aria-labelledby="an-h-detail-screens">
            <h3 id="an-h-detail-screens" className="an-detail__h ui">Screens</h3>
            <Bars rows={page.widths.map((w) => ({ key: w.key, value: w.value, label: DEVICE_LABEL[w.key as Device] ?? w.key }))} />
          </section>
        </div>
        <p className="an-note an-detail__elsewhere">Where its readers are and how they found it show in the globe and Sources panels, narrowed to this page.</p>
      </>
    );
  }

  return (
    <Panel id="detail" title={title} className="an-detail"
      // Only a path the store accepts becomes a link: a "//host/" path would open another site.
      actions={path && validSelection('page', path) ? <a className="an-btn an-detail__open ui" href={path} target="_blank" rel="noopener">Open the page</a> : undefined}>
      <span ref={mark} hidden />
      {body}
    </Panel>
  );
}
