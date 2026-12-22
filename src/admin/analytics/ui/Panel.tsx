// A titled panel that says honestly what it counts: narrowed to the selection, or all readers.
import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { scopeOf } from '../scope.ts';
import type { PanelId } from '../scope.ts';
import { useAnalytics } from '../store.tsx';

export function ScopeBadge({ id }: { id: PanelId }) {
  const { view, label } = useAnalytics();
  const scope = scopeOf(id, view.sel);
  if (!view.sel) return null;
  if (scope === 'narrowed') return <span className="an-badge an-badge--narrowed ui">{label(view.sel)} only</span>;
  if (scope === 'all-readers') return <span className="an-badge an-badge--all ui">All readers</span>;
  return null;
}

/** Keeps one panel's render error inside that panel, instead of blanking the page. */
class PanelBoundary extends Component<{ id: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(`analytics: the ${this.props.id} panel couldn't be drawn`, error, info.componentStack);
  }
  render() {
    return this.state.failed ? <p className="an-empty">This panel couldn't be drawn.</p> : this.props.children;
  }
}

export function Panel({ id, title, note, actions, className, children }: {
  id: PanelId; title: string; note?: ReactNode; actions?: ReactNode; className?: string; children: ReactNode;
}) {
  const { view } = useAnalytics();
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
      <PanelBoundary id={id}>
        {note ? <p className="an-note">{note}</p> : null}
        {children}
      </PanelBoundary>
    </section>
  );
}
