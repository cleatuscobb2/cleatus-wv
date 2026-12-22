// A titled panel that says honestly what it counts: narrowed to the selection, or all readers.
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { scopeOf } from '../scope.ts';
import type { PanelId } from '../scope.ts';
import { useAnalytics } from '../store.tsx';
import { clip } from '../format.ts';

export function ScopeBadge({ id }: { id: PanelId }) {
  const { view, label } = useAnalytics();
  const scope = scopeOf(id, view.sel);
  if (!view.sel) return null;
  if (scope === 'narrowed') {
    // The detail panel's heading is already the page's title; elsewhere a long name is cut short
    // (the chip in the filter row carries it in full).
    const name = id === 'detail' ? 'This page' : clip(label(view.sel), 40);
    return <span className="an-badge an-badge--narrowed ui" title={label(view.sel)}>{name} only</span>;
  }
  if (scope === 'all-readers') return <span className="an-badge an-badge--all ui">All readers</span>;
  return null;
}

/**
 * Keeps one panel's render error inside that panel, instead of blanking the page. A new
 * period, selection or set of numbers (`reset` changes) gives the panel another try.
 */
class PanelBoundary extends Component<{ id: string; reset: readonly unknown[]; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidUpdate(prev: { reset: readonly unknown[] }) {
    const a = prev.reset, b = this.props.reset;
    if (this.state.failed && (a.length !== b.length || a.some((v, i) => !Object.is(v, b[i])))) this.setState({ failed: false });
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(`analytics: the ${this.props.id} panel couldn't be drawn`, error, info.componentStack);
  }
  render() {
    return this.state.failed ? <p className="an-empty">This panel couldn't be drawn.</p> : this.props.children;
  }
}

function useResetKeys() {
  const { view, data, sel } = useAnalytics();
  return [view.days, view.sel?.kind, view.sel?.key, data, sel.series, sel.page] as const;
}

/** The same guard for a section that isn't a Panel (the headline numbers). */
export function Guarded({ id, children }: { id: string; children: ReactNode }) {
  return <PanelBoundary id={id} reset={useResetKeys()}>{children}</PanelBoundary>;
}

export function Panel({ id, title, note, actions, className, children }: {
  id: PanelId; title: string; note?: ReactNode; actions?: ReactNode; className?: string; children: ReactNode;
}) {
  const { view } = useAnalytics();
  const reset = useResetKeys();
  const scope = scopeOf(id, view.sel);
  if (scope === 'hidden') return null;
  const head = `an-h-${id}`;
  return (
    <section className={className ? `an-panel ${className}` : 'an-panel'} data-panel={id} data-scope={scope} aria-labelledby={head}>
      <header className="an-panel__head">
        <h2 id={head} className="an-panel__title ui">{title}</h2>
        <ScopeBadge id={id} />
        {actions ? <div className="an-panel__actions">{actions}</div> : null}
      </header>
      <PanelBoundary id={id} reset={reset}>
        {note ? <p className="an-note">{note}</p> : null}
        {children}
      </PanelBoundary>
    </section>
  );
}
