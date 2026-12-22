/**
 * When they read: the week as a grid of hours, in the reader's own local time.
 * Days run across and hours down on a phone (24 rows of 7); once the panel is
 * wide enough it turns to 7 day rows of 24 hours. One cell takes focus at a
 * time; arrows move it the way the grid is drawn.
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent } from 'react';
import { Panel } from '../ui/Panel.tsx';
import { useTooltip } from '../ui/Tooltip.tsx';
import { useAnalytics } from '../store.tsx';
import { fmt } from '../format.ts';
import { DAY_NAMES, hourText, peakCell, whenCells } from './when.ts';
import type { WhenCell } from './when.ts';

/**
 * Days across, 24 hours down, until the panel itself is wide enough for 24 hour
 * columns of at least 24px each (the hit-target rule): the 2.5rem day-label column,
 * 24 gaps of 2px and 24 cells of 24px (when.css). The panel sits in a half-width
 * column from 900px, so this follows the panel's width, not the window's.
 */
const LABEL_PX = 40, GAP_PX = 2, CELL_PX = 24;
const WIDE_PX = LABEL_PX + 24 * GAP_PX + 24 * CELL_PX; // 664
function usePanelWidth(): [(el: HTMLDivElement | null) => void, number] {
  const [width, setWidth] = useState(0);
  const ro = useRef<ResizeObserver | null>(null);
  const ref = useCallback((el: HTMLDivElement | null) => {
    ro.current?.disconnect();
    ro.current = null;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    ro.current = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.current.observe(el);
  }, []);
  return [ref, width];
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const HOUR_MARKS = new Set([0, 3, 6, 9, 12, 15, 18, 21]);

export default function When() {
  const { data } = useAnalytics();
  const tip = useTooltip();
  const [measure, width] = usePanelWidth();
  const wide = width >= WIDE_PX;
  const hours = data?.hours ?? [];
  const grid = useMemo(() => whenCells(hours), [hours]);
  const peak = useMemo(() => peakCell(hours), [hours]);
  const [at, setAt] = useState<[number, number] | null>(null); // [display row, hour]
  const cells = useRef(new Map<string, HTMLDivElement>());

  const home: [number, number] = peak ? [grid.findIndex((r) => r[0].day === peak.day), peak.hour] : [0, 0];
  const [fr, fh] = at ?? home;

  const showFor = (el: HTMLElement, c: WhenCell) => {
    const r = el.getBoundingClientRect();
    tip.show({ x: r.left + r.width / 2, y: r.top }, (
      <><strong>{fmt(c.value)} {c.value === 1 ? 'view' : 'views'}</strong> {DAY_NAMES[c.day]} {hourText(c.hour)}</>
    ));
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    // Arrows follow what is on screen: on a phone, down is the next hour.
    let r = fr, h = fh;
    const [downR, downH, rightR, rightH] = wide ? [1, 0, 0, 1] : [0, 1, 1, 0];
    switch (e.key) {
      case 'ArrowDown': r += downR; h += downH; break;
      case 'ArrowUp': r -= downR; h -= downH; break;
      case 'ArrowRight': r += rightR; h += rightH; break;
      case 'ArrowLeft': r -= rightR; h -= rightH; break;
      case 'Home': if (e.ctrlKey) { r = 0; h = 0; } else if (wide) h = 0; else r = 0; break;
      case 'End': if (e.ctrlKey) { r = 6; h = 23; } else if (wide) h = 23; else r = 6; break;
      default: return;
    }
    e.preventDefault();
    r = clamp(r, 0, 6); h = clamp(h, 0, 23);
    setAt([r, h]);
    cells.current.get(`${r}:${h}`)?.focus();
  };

  if (!data) return null;

  return (
    <Panel id="when" title="When they read" note="Hours are the reader's own local time.">
      <div ref={measure} className="an-when">
      {!peak ? (
        <p className="an-empty">Counted from when this page goes live.</p>
      ) : (
        <>
          <p className="an-when__peak ui">Busiest hour: <span className="mono">{DAY_NAMES[peak.day]} {hourText(peak.hour)}</span></p>
          <div className={wide ? 'an-when__grid is-wide' : 'an-when__grid is-tall'} role="grid" aria-label="Views by day and hour"
            aria-rowcount={8} aria-colcount={25} onKeyDown={onKey}>
            <div role="row" className="an-when__row">
              <span role="columnheader" className="an-when__corner" style={{ '--r': 1, '--c': 1 } as CSSProperties} />
              {Array.from({ length: 24 }, (_, h) => (
                <span key={h} role="columnheader" aria-label={hourText(h)} className="an-when__hour mono"
                  style={(wide ? { '--r': 1, '--c': h + 2 } : { '--r': h + 2, '--c': 1 }) as CSSProperties}>
                  {wide ? (HOUR_MARKS.has(h) ? h : '') : (h % 2 === 0 ? hourText(h) : '')}
                </span>
              ))}
            </div>
            {grid.map((row, ri) => (
              <div key={row[0].day} role="row" className="an-when__row">
                <span role="rowheader" className="an-when__day ui"
                  style={(wide ? { '--r': ri + 2, '--c': 1 } : { '--r': 1, '--c': ri + 2 }) as CSSProperties}>
                  {DAY_NAMES[row[0].day]}
                </span>
                {row.map((c) => {
                  const focused = ri === fr && c.hour === fh;
                  return (
                    <div key={c.hour} role="gridcell" aria-label={c.label} tabIndex={focused ? 0 : -1}
                      ref={(el) => { if (el) cells.current.set(`${ri}:${c.hour}`, el); else cells.current.delete(`${ri}:${c.hour}`); }}
                      className={`an-when__cell s${c.step}`}
                      style={(wide ? { '--r': ri + 2, '--c': c.hour + 2 } : { '--r': c.hour + 2, '--c': ri + 2 }) as CSSProperties}
                      onPointerEnter={(e) => showFor(e.currentTarget, c)} onPointerLeave={() => tip.hide()}
                      onFocus={(e) => { setAt([ri, c.hour]); showFor(e.currentTarget, c); }} onBlur={() => tip.hide()} />
                  );
                })}
              </div>
            ))}
          </div>
          <div className="an-when__legend ui" aria-hidden="true">
            <span>Fewer</span>
            {[1, 2, 3, 4, 5].map((s) => <span key={s} className={`an-when__swatch s${s}`} />)}
            <span>More</span>
          </div>
          <details className="an-tv">
            <summary className="ui">Table view</summary>
            <div className="an-tv__scroll">
              <table className="an-when__t">
                <thead>
                  <tr><th scope="col" className="ui">Day</th>{Array.from({ length: 24 }, (_, h) => <th key={h} scope="col" className="mono">{hourText(h)}</th>)}</tr>
                </thead>
                <tbody>
                  {grid.map((row) => (
                    <tr key={row[0].day}>
                      <th scope="row" className="ui">{DAY_NAMES[row[0].day]}</th>
                      {row.map((c) => <td key={c.hour} className="mono">{fmt(c.value)}</td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
      </div>
    </Panel>
  );
}
