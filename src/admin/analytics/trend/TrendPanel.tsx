// Views over time: the whole site with readers beside it, or one selection's own views.
import { useCallback } from 'react';
import { Panel } from '../ui/Panel.tsx';
import { useAnalytics } from '../store.tsx';
import { Trend } from './Trend.tsx';
import { seriesState } from './trend-math.ts';
import { clip } from '../format.ts';

export default function TrendPanel() {
  const { data, view, dispatch, sel, label, retry, loading } = useAnalytics();
  const onZoom = useCallback((range: [string, string] | null) => dispatch({ type: 'zoom', range }), [dispatch]);
  if (!data) return null;
  const s = view.sel;
  const days = data.days ?? [];
  // Only this selection's series for this period; an earlier one is held back, not drawn as this one.
  const st = seriesState(s, sel, days.length, loading);
  const series = 'series' in st ? st.series : null;
  const failed = 'error' in st ? st.error : null;
  // The chip and the badge carry the full name; the chart's caption keeps it short.
  const name = s ? `Views from ${clip(label(s), 48)} per day` : 'Views';

  let body;
  if (!s) {
    body = <Trend points={days} name="Views" readers zoom={view.zoom} onZoom={onZoom} />;
  } else if (series) {
    body = <Trend points={series.days} name={name} readers={false} zoom={view.zoom} onZoom={onZoom} />;
  } else {
    body = (
      <div className="an-trend">
        <p className="an-trend__name">{name}</p>
        <div className="an-trend__frame">
          {failed ? (
            <div className="an-trend__wait" role="alert">
              <p>{failed}</p>
              <button type="button" className="an-btn ui" onClick={retry}>Try again</button>
            </div>
          ) : (
            <p className="an-trend__wait">Reading the numbers for {label(s)}…</p>
          )}
        </div>
      </div>
    );
  }
  return <Panel id="trend" title="Views over time">{body}</Panel>;
}
