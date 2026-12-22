/**
 * Where readers go next: a two-column flow (from page, then page) at 560px and up,
 * a stepped list on a phone. A selected page narrows it to the steps that touch it.
 */
import { useMemo, useState } from 'react';
import type { FocusEvent, KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { Panel } from '../ui/Panel.tsx';
import { Bars } from '../ui/Bars.tsx';
import { useTooltip } from '../ui/Tooltip.tsx';
import { useWidth } from '../ui/hooks.ts';
import { useAnalytics } from '../store.tsx';
import { clip, fmt } from '../format.ts';
import { validSelection } from '../selection.ts';
import { flowData, flowLayout, pageJourneys } from './flow.ts';
import type { FlowLink, FlowNode } from './flow.ts';
import type { Journey } from '../types.ts';

const NODE_W = 8;
const GAP = 6;
const PAD = 6;
const SLOT = 24; // the smallest node slot that still gives a 24px hit target and room for its label
const OTHER = 'Other pages';

type Hot = { link: number } | { node: string } | null;
const nodeId = (n: FlowNode) => `${n.side}\n${n.key}`;

function band(l: FlowLink, x0: number, x1: number): string {
  const xm = (x0 + x1) / 2;
  return `M${x0},${l.y0}C${xm},${l.y0} ${xm},${l.y1} ${x1},${l.y1}`
    + `L${x1},${l.y1 + l.w1}C${xm},${l.y1 + l.w1} ${xm},${l.y0 + l.w} ${x0},${l.y0 + l.w}Z`;
}
function spine(l: FlowLink, x0: number, x1: number): string {
  const xm = (x0 + x1) / 2, a = l.y0 + l.w / 2, b = l.y1 + l.w1 / 2;
  return `M${x0},${a}C${xm},${a} ${xm},${b} ${x1},${b}`;
}

/** A height that gives the smallest node on either side a full slot, within reason. */
function heightFor(from: { value: number }[], to: { value: number }[]): number {
  const need = (rows: { value: number }[]) => {
    if (!rows.length) return 0;
    const total = rows.reduce((s, r) => s + r.value, 0);
    const least = Math.min(...rows.map((r) => r.value));
    return least > 0 ? ((SLOT - GAP) * total) / least + GAP * (rows.length - 1) : 0;
  };
  return Math.round(Math.min(480, Math.max(220, need(from), need(to))));
}

function Sankey({ journeys, focus, width }: { journeys: Journey[]; focus: string | null; width: number }) {
  const { titleOf, dispatch } = useAnalytics();
  const tip = useTooltip();
  const [hot, setHot] = useState<Hot>(null);
  const d = useMemo(() => flowData(journeys, focus), [journeys, focus]);
  const height = heightFor(d.from, d.to);
  const { nodes, links } = useMemo(() => flowLayout(d, height, GAP), [d, height]);
  if (!nodes.length || width <= 0) return null;

  const labelW = Math.floor(Math.min(240, width * 0.3));
  const chars = Math.max(4, Math.floor(labelW / 7));
  const fromX = labelW + PAD;
  const toX = width - labelW - PAD - NODE_W;
  const x0 = fromX + NODE_W, x1 = toX;
  const name = (key: string) => (key === '' ? OTHER : titleOf(key));
  // Thin bands are drawn last, so they stay reachable on top of the wide ones.
  const order = links.map((l, i) => ({ l, i })).sort((a, b) => Math.max(b.l.w, b.l.w1) - Math.max(a.l.w, a.l.w1));

  const isHot = (l: FlowLink, i: number) => {
    if (!hot) return false;
    if ('link' in hot) return hot.link === i;
    const [side, key] = hot.node.split('\n');
    return side === 'from' ? l.from === key : l.to === key;
  };
  const linkTip = (l: FlowLink): ReactNode => (
    <span className="an-flow__tip"><i className="an-flow__key" aria-hidden="true" /><span><strong>{fmt(l.value)}</strong> went from {name(l.from)} to {name(l.to)}</span></span>
  );
  const nodeTip = (n: FlowNode): ReactNode => (
    <span>
      <strong>{fmt(n.value)}</strong> {n.side === 'from' ? <>went on from {name(n.key)}</> : <>opened {name(n.key)} next</>}
    </span>
  );
  const at = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY });
  const above = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top }; };
  const leave = () => { setHot(null); tip.hide(); };
  const pick = (key: string) => dispatch({ type: 'select', sel: { kind: 'page', key } });

  return (
    <>
    <div className="an-paths__cols ui" aria-hidden="true"
      style={{ gridTemplateColumns: `${fromX + NODE_W}px 1fr ${width - toX}px` }}>
      <span className="is-from">From</span><span /><span className="is-to">Then</span>
    </div>
    <svg className="an-flow" width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="group"
      aria-label="Steps from one page to the next">
      <g aria-hidden="true">
        {order.map(({ l, i }) => Math.max(l.w, l.w1) < SLOT ? (
          <path key={`hit${i}`} d={spine(l, x0, x1)} className="an-flow__hit" strokeWidth={SLOT}
            onPointerMove={(e) => { setHot({ link: i }); tip.show(at(e), linkTip(l)); }} onPointerLeave={leave} />
        ) : null)}
        {order.map(({ l, i }) => (
          <path key={i} d={band(l, x0, x1)} className={isHot(l, i) ? 'an-flow__link is-hot' : 'an-flow__link'}
            onPointerMove={(e) => { setHot({ link: i }); tip.show(at(e), linkTip(l)); }} onPointerLeave={leave} />
        ))}
      </g>
      {nodes.map((n) => {
        const other = n.key === '';
        // A path the store wouldn't accept is shown, but never offered as a pick.
        const pickable = !other && validSelection('page', n.key) !== null;
        const picked = pickable && n.key === focus;
        const left = n.side === 'from';
        const x = left ? fromX : toX;
        const mid = n.y + n.h / 2;
        const hitH = Math.max(SLOT, n.h);
        const hitY = Math.min(Math.max(0, mid - hitH / 2), Math.max(0, height - hitH));
        const hitX = left ? 0 : toX;
        const hitW = left ? fromX + NODE_W : width - toX;
        const title = name(n.key);
        const show = (e: FocusEvent<SVGGElement>) => { setHot({ node: nodeId(n) }); tip.show(above(e.currentTarget), nodeTip(n)); };
        const key = (e: KeyboardEvent<SVGGElement>) => {
          if (!pickable || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          pick(n.key);
        };
        const cls = ['an-flow__node', other ? 'is-other' : pickable ? 'is-pickable' : '', picked ? 'is-picked' : ''].filter(Boolean).join(' ');
        return (
          <g key={nodeId(n)} className={cls} tabIndex={0}
            role={pickable ? 'button' : 'img'} aria-pressed={pickable ? picked : undefined}
            aria-label={other
              ? `${OTHER}: ${fmt(n.value)} ${left ? 'went on from them' : 'opened one next'}`
              : `${title}: ${fmt(n.value)} ${left ? 'went on from it' : 'opened it next'}.${pickable ? (picked ? ' Selected' : ' Select this page') : ''}`}
            onPointerMove={(e) => { setHot({ node: nodeId(n) }); tip.show(at(e), nodeTip(n)); }} onPointerLeave={leave}
            onFocus={show} onBlur={leave} onKeyDown={key} onClick={pickable ? () => pick(n.key) : undefined}>
            <rect className="an-flow__hitbox" x={hitX} y={hitY} width={hitW} height={hitH} />
            <rect className="an-flow__bar" x={x} y={n.y} width={NODE_W} height={Math.max(1, n.h)} rx={1} />
            <text className="an-flow__label" x={left ? fromX - PAD : toX + NODE_W + PAD} y={mid}
              textAnchor={left ? 'end' : 'start'} dominantBaseline="middle">
              {clip(title, chars)}
            </text>
          </g>
        );
      })}
    </svg>
    </>
  );
}

export default function Paths() {
  const { data, view, titleOf, sel } = useAnalytics();
  const [ref, width] = useWidth<HTMLDivElement>();
  const focus = view.sel?.kind === 'page' ? view.sel.key : null;
  // The page's own "came from", only when the store's detail is this page's (an earlier pick's may linger).
  const cameFrom = focus !== null && sel.for?.kind === 'page' && sel.for.key === focus && sel.page?.path === focus ? sel.page.cameFrom : null;
  const journeys = useMemo(() => pageJourneys(data?.journeys ?? [], focus, cameFrom), [data, focus, cameFrom]);
  const steps = journeys.slice(0, 12).map((j) => ({
    key: `${j.from}>${j.to}`, value: j.value, label: titleOf(j.from), sub: `→ ${titleOf(j.to)}`,
  }));
  const has = journeys.length > 0;

  return (
    <Panel id="paths" title="How readers move on" note="From the page they were on to the page they opened next.">
      {has ? null : <p className="an-empty">{focus !== null ? "None of the site's most common steps touch this page." : 'No steps from one page to another counted yet.'}</p>}
      {/* Always mounted, so useWidth measures it from the first render; hidden under 560px by CSS. */}
      <div className={has ? 'an-paths__wide' : 'an-paths__wide is-empty'} ref={ref}>
        {has ? (
          <Sankey journeys={journeys} focus={focus} width={Math.floor(width)} />
        ) : null}
      </div>
      {has ? (
        <>
          <div className="an-paths__narrow">
            <Bars rows={steps} />
          </div>
          <details className="an-tv">
            <summary className="ui">Table view</summary>
            <div className="an-tv__scroll">
              <table>
                <thead><tr><th scope="col">From</th><th scope="col">Then</th><th scope="col" className="is-n">Views</th></tr></thead>
                <tbody>
                  {journeys.map((j) => (
                    <tr key={`${j.from}>${j.to}`}>
                      <td>{titleOf(j.from)}</td>
                      <td>{titleOf(j.to)}</td>
                      <td className="is-n mono">{fmt(j.value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      ) : null}
    </Panel>
  );
}
