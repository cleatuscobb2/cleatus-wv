/**
 * How fast it feels: Google's three web-vitals grades, as measured in readers'
 * own browsers, for the whole site or the selected page, and the pages whose
 * loading is most often poor.
 */
import { Panel } from '../ui/Panel.tsx';
import { Bars } from '../ui/Bars.tsx';
import { useAnalytics } from '../store.tsx';
import { fmt, pct } from '../format.ts';
import { validSelection } from '../selection.ts';
import { slowest, speedTotals } from './speed.ts';
import type { Metric } from './speed.ts';

const METRICS: { m: Metric; name: string; about: string; short: string }[] = [
  { m: 'lcp', name: 'Loading', about: 'time until the main content shows', short: 'LCP' },
  { m: 'inp', name: 'Responding', about: 'delay after a tap or click', short: 'INP' },
  { m: 'cls', name: 'Stability', about: 'how much the page jumps around', short: 'CLS' },
];

export default function Speed() {
  const { view, dispatch, data, titleOf } = useAnalytics();
  if (!data) return null;
  const pages = data.pages ?? [];
  const path = view.sel?.kind === 'page' ? view.sel.key : null;
  const rows = METRICS.map((x) => {
    const t = speedTotals(pages, path, x.m);
    return { ...x, t, g: pct(t.g, t.total), o: pct(t.o, t.total), p: pct(t.p, t.total) };
  });
  const slow = slowest(pages);

  return (
    <Panel id="speed" title="How fast it feels" note="Measured in readers' real browsers.">
      <div className="an-speed">
        {rows.map((r) => (
          <div key={r.m} className="an-speed__metric">
            <div className="an-speed__head">
              <strong className="ui">{r.name} <abbr className="an-speed__abbr" title={r.short}>({r.short})</abbr></strong>
              <span className="an-note">{r.about}</span>
            </div>
            {r.t.total ? (
              <>
                <div className="an-speed__bar" role="img" aria-label={`${r.name}: ${r.g}% good, ${r.o}% needs work, ${r.p}% poor`}>
                  {r.t.g ? <span className="is-good" style={{ flexGrow: r.t.g }} /> : null}
                  {r.t.o ? <span className="is-warn" style={{ flexGrow: r.t.o }} /> : null}
                  {r.t.p ? <span className="is-poor" style={{ flexGrow: r.t.p }} /> : null}
                </div>
                <div className="readout an-speed__key ui">
                  <span>✓ <span className="mono">{r.g}%</span> good</span>
                  <span>~ <span className="mono">{r.o}%</span> needs work</span>
                  <span>! <span className="mono">{r.p}%</span> poor</span>
                </div>
              </>
            ) : (
              <p className="an-empty">Counted from when this page goes live.</p>
            )}
          </div>
        ))}
      </div>
      <h3 className="an-speed__h ui">Slowest pages</h3>
      <p className="an-note">Share of measured visits where loading was poor.</p>
      <Bars rows={slow.map((x) => ({ key: x.path, value: x.poorPct, label: titleOf(x.path), sub: `${fmt(x.measured)} visits measured`, pickable: validSelection('page', x.path) !== null }))}
        unit="% slow" max={100} picked={path} empty="None so far."
        onPick={(key) => dispatch({ type: 'select', sel: { kind: 'page', key } })} />
      <details className="an-tv">
        <summary className="ui">Table view</summary>
        <div className="an-tv__scroll">
        <table className="an-speed__t">
          <thead><tr><th scope="col" className="ui">Measure</th><th scope="col" className="ui">Good</th><th scope="col" className="ui">Needs work</th><th scope="col" className="ui">Poor</th><th scope="col" className="ui">Measured</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.m}>
                <th scope="row" className="ui">{r.name}</th>
                {r.t.total
                  ? <><td className="mono">{r.g}%</td><td className="mono">{r.o}%</td><td className="mono">{r.p}%</td></>
                  : <><td className="mono">–</td><td className="mono">–</td><td className="mono">–</td></>}
                <td className="mono">{fmt(r.t.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </details>
    </Panel>
  );
}
