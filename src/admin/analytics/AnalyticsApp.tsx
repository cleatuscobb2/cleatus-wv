/**
 * The analytics page's one React root (client:only, /admin/analytics only).
 * It picks the data source once, then lays out the filter row and every panel.
 * Each panel lives in its lane's folder and only ever replaces its own file.
 */
import { Suspense, lazy, useEffect, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { pickSource } from './data.ts';
import type { Source } from './data.ts';
import { vizVars } from './palette.ts';
import { AnalyticsProvider, useAnalytics } from './store.tsx';
import { TooltipProvider } from './ui/Tooltip.tsx';
import { Guarded } from './ui/Panel.tsx';
import { FilterRow } from './frame/FilterRow.tsx';
import Kpis from './kpis/Kpis.tsx';
import TrendPanel from './trend/TrendPanel.tsx';
import Insights from './insights/Insights.tsx';
import Globe from './globe/Globe.tsx';
import NarrowedPages from './pages/NarrowedPages.tsx';
import Pages from './pages/Pages.tsx';
import Paths from './paths/Paths.tsx';
import When from './when/When.tsx';
import Sources from './more/Sources.tsx';
import Speed from './speed/Speed.tsx';

// Kept out of the first download (the island's 100 KB budget): the page detail and its click map,
// needed only after a pick, and the compact panels at the foot of the page. The filter row,
// headline numbers, trend and insights stay in the first chunk.
const PageDetail = lazy(() => import('./pages/PageDetail.tsx'));
const People = lazy(() => import('./more/People.tsx'));
const Search = lazy(() => import('./more/Search.tsx'));
const Vercel = lazy(() => import('./more/Vercel.tsx'));

/** While a lazy panel's code loads: its own empty frame, under its own title, so nothing jumps. */
function Frame({ id, title }: { id: string; title: string }) {
  return (
    <section className="an-panel an-panel--waiting" data-panel={id} aria-busy="true">
      <header className="an-panel__head"><h2 className="an-panel__title ui">{title}</h2></header>
      <p className="an-empty">Reading the numbers…</p>
    </section>
  );
}
function Lazy({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return <Suspense fallback={<Frame id={id} title={title} />}>{children}</Suspense>;
}

function Layout() {
  const { data, loading, error, retry, sel, view, label } = useAnalytics();
  const pagePicked = view.sel?.kind === 'page';
  // Numbers for another period than the one picked (its load failed) stay dimmed too.
  const shownDays = data?.days?.length ?? 0;
  const stale = shownDays > 0 && shownDays !== view.days;
  const busy = loading || sel.loading || stale;
  return (
    <div className={busy ? 'an-app is-loading' : 'an-app'} aria-busy={busy}>
      <FilterRow />
      {data?.fixture ? (
        <p className="an-banner">Sample numbers for building this page. None of them are real readers.</p>
      ) : null}
      {data && !data.measuredSince ? (
        <p className="an-banner">
          Clicks, time, depth, cities and repeat visits start counting when this page goes live. Views, countries, referrers and devices already have history.
        </p>
      ) : null}
      {error && data ? (
        <div className="an-banner an-banner--error" role="alert">
          <span>{error}</span>
          <button type="button" className="an-btn ui" onClick={retry}>Try again</button>
        </div>
      ) : null}
      {data && sel.error && view.sel ? (
        <div className="an-banner an-banner--error" role="alert">
          <span>Numbers for {label(view.sel)} didn't load: {sel.error}</span>
          <button type="button" className="an-btn ui" onClick={retry}>Try again</button>
        </div>
      ) : null}
      {error && !data ? (
        <section className="an-panel an-failed" role="alert" aria-labelledby="an-h-failed">
          <h2 id="an-h-failed" className="an-panel__title ui">Couldn't read the numbers</h2>
          <p className="an-note">{error}</p>
          <button type="button" className="an-btn ui" onClick={retry}>Try again</button>
        </section>
      ) : null}
      {!data && !error ? <p className="an-empty">Reading the numbers…</p> : null}
      {data ? (
        <>
          <Guarded id="views"><Kpis /></Guarded>
          <TrendPanel />
          <Insights />
          <Globe />
          <NarrowedPages />
          <div className="an-pages-grid">
            <Pages />
            {pagePicked && view.sel ? <Lazy id="detail" title={label(view.sel)}><PageDetail /></Lazy> : null}
          </div>
          <div className="an-two">
            <Paths />
            <When />
          </div>
          <div className="an-compact">
            <Sources />
            <Lazy id="people" title="Readers and their devices"><People /></Lazy>
            <Lazy id="search" title="What they search for"><Search /></Lazy>
            <Speed />
            <Lazy id="vercel" title="Vercel's numbers"><Vercel /></Lazy>
          </div>
        </>
      ) : null}
    </div>
  );
}

export default function AnalyticsApp() {
  const [source, setSource] = useState<Source | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    pickSource().then(setSource, (e) => setFailed((e instanceof Error && e.message) || "Couldn't start the page."));
  }, []);
  // The colour variables sit on the outermost element so the tooltip, outside the layout, gets them too.
  return (
    <div className="an-root" style={vizVars() as CSSProperties}>
      {source ? (
        // The store is outermost, so tooltip content may read it too.
        <AnalyticsProvider source={source}>
          <TooltipProvider>
            <Layout />
          </TooltipProvider>
        </AnalyticsProvider>
      ) : (
        <p className="an-empty" role={failed ? 'alert' : undefined}>{failed ?? 'Reading the numbers…'}</p>
      )}
    </div>
  );
}
