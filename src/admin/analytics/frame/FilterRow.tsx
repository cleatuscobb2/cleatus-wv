// The one row of filters above everything: the period, and the current selection as a chip.
import { PERIODS } from '../selection.ts';
import type { Days } from '../selection.ts';
import { useAnalytics } from '../store.tsx';
import { clip } from '../format.ts';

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
        // A long title is cut to fit the pill; the whole name is its tooltip and accessible name.
        <div className="an-chip" title={label(view.sel)}>
          <span className="an-chip__text ui">
            <span aria-hidden="true">Showing: {clip(label(view.sel), 40)}</span>
            <span className="an-sr">Showing: {label(view.sel)}</span>
          </span>
          <button type="button" className="an-chip__clear" aria-label="Clear the selection"
            onClick={() => dispatch({ type: 'clear' })}>✕</button>
        </div>
      ) : null}
    </div>
  );
}
