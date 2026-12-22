// Views over time: the whole site with readers beside it, or one selection's own views.
import { useCallback } from 'react';
import { Panel } from '../ui/Panel.tsx';
import { useAnalytics } from '../store.tsx';
import { Trend } from './Trend.tsx';
import { seriesFor } from './trend-math.ts';
import { clip } from '../format.ts';

export default function TrendPanel() {
  const { data, view, dispatch, sel, label } = useAnalytics();
  const onZoom = useCallback((range: [string, string] | null) => dispatch({ type: 'zoom', range }), [dispatch]);
  if (!data) return null;
  const s = view.sel;
  const days = data.days ?? [];
  // Only this selection's series for this period; an earlier one is held back, not drawn as this one.
  const series = seriesFor(s, sel.series, days.length);
  const failed = sel.error && !sel.loading ? sel.error : null;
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
          <p className="an-trend__wait" role={failed ? 'alert' : undefined}>{failed ?? `Reading the numbers for ${label(s)}…`}</p>
        </div>
      </div>
    );
  }
  return <Panel id="trend" title="Views over time">{body}</Panel>;
}
