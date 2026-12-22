// Views per day as a line, drawn at the width it shows. Hover, tap or the arrow keys
// read a day; a sideways drag zooms this chart only. A vertical swipe still scrolls.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as RPointerEvent } from 'react';
import { compact, dayLabel, fmt, rangeLabel } from '../format.ts';
import { useTooltip } from '../ui/Tooltip.tsx';
import { useWidth } from '../ui/hooks.ts';
import { brushRange, busiest, dateTickLabels, dateTicks, linePath, nearestIndex, niceMax, yTicks, zoomSlice } from './trend-math.ts';
import type { TrendPoint } from './trend-math.ts';

export type { TrendPoint } from './trend-math.ts';

const L = 44, R = 72, T = 14, B = 26;
const DRAG = 6; // px of sideways movement before a press becomes a drag

type Press = { id: number; x0: number; i0: number; dragging: boolean };

export function Trend({ points, name, readers, zoom, onZoom }: {
  points: TrendPoint[]; name: string; readers: boolean; zoom: [string, string] | null; onZoom(r: [string, string] | null): void;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const tip = useTooltip();
  const [at, setAt] = useState<number | null>(null);
  const [brush, setBrush] = useState<[number, number] | null>(null);
  const press = useRef<Press | null>(null);

  const shown = zoomSlice(points ?? [], zoom);
  const zoomed = shown.length < (points ?? []).length;
  const n = shown.length;
  const narrow = width > 0 && width < 560;
  const W = Math.max(280, Math.round(width));
  const H = narrow ? 220 : 260;
  const plotW = W - L - R, plotH = H - T - B;
  const top = Math.max(0, ...shown.map((p) => Math.max(p.views, readers ? p.visitors ?? 0 : 0)));
  const max = niceMax(top);
  const x = (i: number) => L + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => T + (1 - v / max) * plotH;
  const allZero = n > 0 && top === 0;
  const best = busiest(shown);
  const total = shown.reduce((s, p) => s + p.views, 0);

  // A new zoom, period or selection: forget the crosshair and any half-drawn brush.
  const key = `${shown[0]?.day ?? ''}|${n}|${name}`;
  useEffect(() => { setAt(null); setBrush(null); tip.hide(); }, [key]);

  const showTip = useCallback((i: number) => {
    const svg = svgRef.current;
    const p = shown[i];
    if (!svg || !p) return;
    const r = svg.getBoundingClientRect();
    const sx = r.width / W;
    tip.show({ x: r.left + x(i) * sx, y: r.top + y(p.views) * sx }, (
      <>
        <div className="an-tip__head mono">{dayLabel(p.day)}</div>
        <div><i className="an-tkey an-tkey--views" aria-hidden="true" /><strong>{fmt(p.views)}</strong> {p.views === 1 ? 'view' : 'views'}</div>
        {readers ? (
          <div><i className="an-tkey an-tkey--readers" aria-hidden="true" /><strong>{fmt(p.visitors ?? 0)}</strong> {(p.visitors ?? 0) === 1 ? 'reader' : 'readers'}</div>
        ) : null}
      </>
    ));
  }, [shown, W, readers, tip]);

  const moveTo = (i: number | null) => {
    setAt(i);
    if (i === null) tip.hide(); else showTip(i);
  };

  const indexAt = (clientX: number) => {
    const svg = svgRef.current;
    if (!svg) return 0;
    const r = svg.getBoundingClientRect();
    return nearestIndex(((clientX - r.left) / r.width) * W, L, plotW, n);
  };

  const onPointerDown = (e: RPointerEvent<SVGSVGElement>) => {
    if (!n || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const i = indexAt(e.clientX);
    press.current = { id: e.pointerId, x0: e.clientX, i0: i, dragging: false };
    moveTo(i);
  };
  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (!n) return;
    const i = indexAt(e.clientX);
    const p = press.current;
    if (p && p.id === e.pointerId) {
      if (!p.dragging && Math.abs(e.clientX - p.x0) >= DRAG && n > 1) {
        p.dragging = true;
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the pointer may already be gone */ }
      }
      if (p.dragging) setBrush([p.i0, i]);
    }
    moveTo(i);
  };
  const endPress = (e: RPointerEvent<SVGSVGElement>, commit: boolean) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    press.current = null;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* not captured */ }
    if (p.dragging) {
      setBrush(null);
      const range = commit ? brushRange(shown.map((d) => d.day), p.i0, indexAt(e.clientX)) : null;
      if (range) { moveTo(null); onZoom(range); }
    }
  };
  const onPointerLeave = (e: RPointerEvent<SVGSVGElement>) => {
    if (press.current) return;
    if (e.pointerType === 'mouse') moveTo(null);
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    if (!n) return;
    let i: number | null = at;
    if (e.key === 'ArrowLeft') i = at === null ? n - 1 : Math.max(0, at - 1);
    else if (e.key === 'ArrowRight') i = at === null ? n - 1 : Math.min(n - 1, at + 1);
    else if (e.key === 'Home') i = 0;
    else if (e.key === 'End') i = n - 1;
    else if (e.key === 'Escape') { if (at === null) return; i = null; }
    else return;
    e.preventDefault();
    moveTo(i);
  };

  const views = shown.map((p) => p.views);
  const line = linePath(views, x, y);
  const area = n > 1 ? `${line}L${x(n - 1).toFixed(1)},${y(0).toFixed(1)}L${x(0).toFixed(1)},${y(0).toFixed(1)}Z` : '';
  const others = readers ? linePath(shown.map((p) => p.visitors ?? 0), x, y) : '';
  const last = n ? shown[n - 1] : null;
  const endViews = last ? y(last.views) : 0;
  const endReaders = last ? y(last.visitors ?? 0) : 0;
  const endsApart = Math.abs(endViews - endReaders) >= 14;
  const labelCount = narrow ? 4 : 7;
  const ticks = dateTicks(n, labelCount);
  const tickLabels = dateTickLabels(shown.map((p) => p.day), ticks, dayLabel).map((t, k) => [ticks[k], t] as const);

  // The busiest day's label sits above its dot, kept inside the plot.
  let bestLabel: { x: number; y: number; anchor: 'start' | 'middle' | 'end'; text: string } | null = null;
  if (best) {
    const bi = shown.findIndex((p) => p.day === best.day);
    const bx = x(bi), by = y(best.views);
    const text = `${fmt(best.views)} on ${dayLabel(best.day)}`;
    const half = text.length * 3.6;
    const anchor = bx - half < L ? 'start' : bx + half > W - 8 ? 'end' : 'middle';
    bestLabel = { x: anchor === 'start' ? Math.max(bx - 6, L) : anchor === 'end' ? bx + 6 : bx, y: Math.max(by - 10, T + 2), anchor, text };
    if (by - 10 < T + 2) bestLabel.y = by + 20;
  }
  const bestIndex = best ? shown.findIndex((p) => p.day === best.day) : -1;

  const summary = n
    ? `${name}: ${fmt(total)} views over ${n} ${n === 1 ? 'day' : 'days'}${best ? `, most on ${dayLabel(best.day)}` : ''}. Use the left and right arrow keys to read each day. A table view follows.`
    : `${name}: no days to show.`;

  return (
    <div className="an-trend">
      {readers ? (
        <ul className="an-legend" aria-label="Lines">
          <li><i className="an-lkey an-lkey--views" aria-hidden="true" />Views</li>
          <li><i className="an-lkey an-lkey--readers" aria-hidden="true" />Readers, estimated each day</li>
        </ul>
      ) : (
        <p className="an-trend__name">{name}</p>
      )}
      {best ? (
        <p className="an-trend__busiest">Busiest day: <b>{dayLabel(best.day)}</b>, <b>{fmt(best.views)}</b> {best.views === 1 ? "view" : "views"}</p>
      ) : null}
      {zoomed && zoom ? (
        <div className="an-trend__zoom">
          <p className="an-note">Zoomed to {rangeLabel(shown[0].day, shown[n - 1].day)}. The numbers above cover the whole period.</p>
          <button type="button" className="an-btn ui" onClick={() => onZoom(null)}>Show all {points.length} days</button>
        </div>
      ) : null}
      {!n ? <p className="an-empty">No days counted in this period.</p> : null}
      <div className="an-trend__box" ref={box} style={{ height: H }} hidden={!n}>
        {width > 0 && n ? (
          <svg ref={svgRef} className="an-trend__plot" width={W} height={H} viewBox={`0 0 ${W} ${H}`}
            role="img" aria-label={summary} tabIndex={0}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove}
            onPointerUp={(e) => endPress(e, true)} onPointerCancel={(e) => endPress(e, false)}
            onPointerLeave={onPointerLeave} onKeyDown={onKeyDown}
            onFocus={() => { if (!press.current && at === null && n) moveTo(n - 1); }} onBlur={() => moveTo(null)}>
            {yTicks(max).map((t) => (
              <g key={t}>
                <line className="an-trend__grid" x1={L} x2={W - R} y1={y(t)} y2={y(t)} />
                <text className="an-trend__axis" x={L - 8} y={y(t) + 4} textAnchor="end">{compact(t)}</text>
              </g>
            ))}
            {tickLabels.map(([i, text]) => (
              <text key={i} className="an-trend__axis" x={x(i)} y={H - 7} textAnchor="middle">{text}</text>
            ))}
            {brush ? (
              <rect className="an-trend__brush" x={Math.min(x(brush[0]), x(brush[1]))} y={T}
                width={Math.abs(x(brush[1]) - x(brush[0]))} height={plotH} />
            ) : null}
            {area && !allZero ? <path className="an-trend__wash" d={area} /> : null}
            {readers && n > 1 ? <path className="an-trend__line an-trend__line--readers" d={others} /> : null}
            {n > 1 ? <path className="an-trend__line an-trend__line--views" d={line} /> : null}
            {n === 1 && last ? <circle className="an-trend__dot" cx={x(0)} cy={endViews} r={4} /> : null}
            {last && n > 1 ? (
              <>
                <text className="an-trend__end" x={x(n - 1) + 8} y={endViews + 4}>Views</text>
                {readers && endsApart ? <text className="an-trend__end an-trend__end--muted" x={x(n - 1) + 8} y={endReaders + 4}>Readers</text> : null}
              </>
            ) : null}
            {best && bestLabel && bestIndex >= 0 ? (
              <>
                <circle className="an-trend__dot" cx={x(bestIndex)} cy={y(best.views)} r={4} />
                <text className="an-trend__best" x={bestLabel.x} y={bestLabel.y} textAnchor={bestLabel.anchor}>{bestLabel.text}</text>
              </>
            ) : null}
            {at !== null && shown[at] ? (
              <g className="an-trend__cross" aria-hidden="true">
                <line className="an-trend__hair" x1={x(at)} x2={x(at)} y1={T} y2={H - B} />
                {readers ? <circle className="an-trend__dot an-trend__dot--readers" cx={x(at)} cy={y(shown[at].visitors ?? 0)} r={4} /> : null}
                <circle className="an-trend__dot" cx={x(at)} cy={y(shown[at].views)} r={4} />
              </g>
            ) : null}
            <rect className="an-trend__hit" x={L} y={T} width={plotW} height={plotH} />
          </svg>
        ) : null}
      </div>
      {allZero ? <p className="an-empty">No views counted in this period.</p> : null}
      {n ? (
        <details className="an-tv">
          <summary className="ui">Table view</summary>
          <table className="an-trend__table">
            <thead><tr><th scope="col">Day</th><th scope="col">Views</th>{readers ? <th scope="col">Readers</th> : null}</tr></thead>
            <tbody>
              {[...shown].reverse().map((p) => (
                <tr key={p.day}>
                  <td className="mono">{dayLabel(p.day)}</td>
                  <td className="mono">{fmt(p.views)}</td>
                  {readers ? <td className="mono">{fmt(p.visitors ?? 0)}</td> : null}
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </div>
  );
}
