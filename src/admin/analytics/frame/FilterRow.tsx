// The one row of filters above everything: the period, and the current selection as a chip.
import { PERIODS } from '../selection.ts';
import type { Days } from '../selection.ts';
import { useAnalytics } from '../store.tsx';

const periodName = (d: Days) => (d === 365 ? '1 year' : `${d} days`);

export function FilterRow() {
  const { view, dispatch, label } = useAnalytics();
  return (
    <div className="an-filters">
      <div className="an-seg" role="group" aria-label="Period">
        {PERIODS.map((d) => (
          <button key={d} type="button" className="ui" aria-pressed={view.days === d}
            onClick={() => dispatch({ type: 'days', days: d })}>
            {periodName(d)}
          </button>
        ))}
      </div>
      {view.sel ? (
        <div className="an-chip">
          <span className="an-chip__text ui">Showing: {label(view.sel)}</span>
          <button type="button" className="an-chip__clear" aria-label="Clear the selection"
            onClick={() => dispatch({ type: 'clear' })}>✕</button>
        </div>
      ) : null}
    </div>
  );
}
