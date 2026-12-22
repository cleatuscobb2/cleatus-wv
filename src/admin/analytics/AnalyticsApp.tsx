/**
 * The analytics page's one React root (client:only, /admin/analytics only).
 * It picks the data source once, then lays out the filter row and every panel.
 * Each panel lives in its lane's folder and only ever replaces its own file.
 */
import { useEffect, useState } from 'react';
import type { CSSProperties } from 'react';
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
import PageDetail from './pages/PageDetail.tsx';
import Paths from './paths/Paths.tsx';
import When from './when/When.tsx';
import Sources from './more/Sources.tsx';
import People from './more/People.tsx';
import Search from './more/Search.tsx';
import Speed from './speed/Speed.tsx';
import Vercel from './more/Vercel.tsx';

function Layout() {
  const { data, loading, error, retry, sel, view, label } = useAnalytics();
  const busy = loading || sel.loading;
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
            <PageDetail />
          </div>
          <div className="an-two">
            <Paths />
            <When />
          </div>
          <div className="an-compact">
            <Sources />
            <People />
            <Search />
            <Speed />
            <Vercel />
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
