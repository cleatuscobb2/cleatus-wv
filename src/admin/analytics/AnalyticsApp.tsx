/**
 * The analytics page's one React root (client:only, /admin/analytics only).
 * It picks the data source once, then lays out the filter row and every panel.
 * Each panel lives in its lane's folder and only ever replaces its own file.
 */
import { Component, Suspense, lazy, useEffect, useState } from 'react';
import type { ComponentType, CSSProperties, ErrorInfo, ReactNode } from 'react';
import { pickSource } from './data.ts';
import type { Source } from './data.ts';
import { vizVars } from './palette.ts';
import { AnalyticsProvider, useAnalytics } from './store.tsx';
import { TooltipProvider } from './ui/Tooltip.tsx';
import { Guarded, ScopeBadge } from './ui/Panel.tsx';
import type { PanelId } from './scope.ts';
import { lazyNote } from './frame/lazy-note.ts';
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
// Importers, not lazy components: a retry builds a fresh React.lazy (React keeps a failed one's
// rejection), so "Try again" really fetches again.
type Importer = () => Promise<{ default: ComponentType }>;
const PageDetail: Importer = () => import('./pages/PageDetail.tsx');
const People: Importer = () => import('./more/People.tsx');
const Search: Importer = () => import('./more/Search.tsx');
const Vercel: Importer = () => import('./more/Vercel.tsx');

/**
 * A lazy panel's own frame, under its own title and badge (and the loaded panel's class), so
 * nothing jumps: while its code loads, and with a note and a button if it couldn't.
 */
function Frame({ id, title, className, busy, children }: {
  id: PanelId; title: string; className?: string; busy?: boolean; children: ReactNode;
}) {
  return (
    <section className={className ? `an-panel ${className}` : 'an-panel'} data-panel={id} aria-busy={busy || undefined}>
      <header className="an-panel__head">
        <h2 className="an-panel__title ui">{title}</h2>
        <ScopeBadge id={id} />
      </header>
      {children}
    </section>
  );
}

// One lazy component per importer and attempt, kept outside render: a component that suspends
// before it first commits loses its hooks' state, so a lazy made in useMemo would be made anew
// (and import again) on every try, never settling.
const lazies = new Map<Importer, { attempt: number; Panel: ComponentType }>();
function lazyFor(load: Importer, attempt: number): ComponentType {
  const had = lazies.get(load);
  if (had && had.attempt === attempt) return had.Panel;
  const Panel = lazy(load);
  lazies.set(load, { attempt, Panel });
  return Panel;
}

function LazyPanel({ load, attempt }: { load: Importer; attempt: number }) {
  const Panel = lazyFor(load, attempt);
  return <Panel />;
}

type FrameProps = { id: PanelId; title: string; className?: string };
/** Keeps a panel whose code didn't load inside its own frame, instead of unmounting the page. */
class LazyBoundary extends Component<FrameProps & { load: Importer }, { failures: number; error: unknown; attempt: number }> {
  state = { failures: 0, error: null as unknown, attempt: 0 };
  static getDerivedStateFromError(error: unknown) { return { error }; }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    this.setState((s) => ({ failures: s.failures + 1 }));
    console.error(`analytics: the ${this.props.id} panel's code couldn't load`, error, info.componentStack);
  }
  render() {
    const { id, title, className, load } = this.props;
    const { error, failures, attempt } = this.state;
    if (error) {
      const note = lazyNote(Math.max(1, failures), error);
      return (
        <Frame id={id} title={title} className={className}>
          <div role="alert" className="an-lazy-failed">
            <p className="an-empty">{note.text}</p>
            {note.action === 'reload' ? (
              <button type="button" className="an-btn ui" onClick={() => location.reload()}>Reload</button>
            ) : (
              <button type="button" className="an-btn ui" onClick={() => this.setState((s) => ({ error: null, attempt: s.attempt + 1 }))}>Try again</button>
            )}
          </div>
        </Frame>
      );
    }
    return (
      <Suspense fallback={<Frame id={id} title={title} className={className} busy><p className="an-empty">Reading the numbers…</p></Frame>}>
        <LazyPanel load={load} attempt={attempt} />
      </Suspense>
    );
  }
}
function Lazy(props: FrameProps & { load: Importer }) {
  return <LazyBoundary {...props} />;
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
            {pagePicked && view.sel ? <Lazy id="detail" title={label(view.sel)} className="an-detail" load={PageDetail} /> : null}
          </div>
          <div className="an-two">
            <Paths />
            <When />
          </div>
          <div className="an-compact">
            <Sources />
            <Lazy id="people" title="Readers and their devices" load={People} />
            <Lazy id="search" title="What they search for" load={Search} />
            <Speed />
            <Lazy id="vercel" title="Vercel's numbers" load={Vercel} />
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
