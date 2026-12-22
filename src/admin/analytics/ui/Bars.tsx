// Ranked rows: label and value over a thin bar. Rows become toggle buttons when they can be picked.
import { useState } from 'react';
import { fmt, withUnit } from '../format.ts';
import type { BarRow } from '../types.ts';

/** The number (and a tight "%") in mono; a word unit after it in the interface face. */
function Value({ n, unit = '', format = fmt }: { n: number; unit?: string; format?(n: number): string }) {
  const u = unit.trim();
  const tight = u.startsWith('%') ? '%' : '';
  const word = u.slice(tight.length).trim();
  return (
    <>
      <span className="mono">{withUnit(format(n), tight)}</span>
      {word ? <span className="an-bars__unit ui"> {word}</span> : null}
    </>
  );
}

/**
 * `max` sets what a full bar means (100 for percentages); without it the largest row fills the track.
 * `limit` shows that many rows first, with "Show all N <more>" for the rest (nothing is cut for good).
 * `format` writes the number (default: a whole count). A row with `pickable: false` stays plain text while the rest of the list can be picked.
 */
export function Bars({ rows, onPick, picked = null, unit, max, format, limit, more = '', empty = 'Nothing counted yet.' }: {
  rows: BarRow[]; onPick?(key: string): void; picked?: string | null; unit?: string; max?: number; format?(n: number): string;
  limit?: number; more?: string; empty?: string;
}) {
  const [all, setAll] = useState(false);
  if (!rows.length) return <p className="an-empty">{empty}</p>;
  const top = max !== undefined && max > 0 ? max : Math.max(0, ...rows.map((r) => r.value));
  const cut = limit !== undefined && !all && rows.length > limit;
  // A picked row past the cut stays on screen.
  const shown = cut ? rows.filter((r, i) => i < limit || r.key === picked) : rows;
  return (
    <>
    <ul className="an-bars">
      {shown.map((r) => {
        const isPicked = picked !== null && picked === r.key;
        const width = top > 0 ? Math.min(100, Math.max(0, (r.value / top) * 100)) : 0;
        const inner = (
          <>
            <span className="an-bars__text">
              <span className="an-bars__label">
                {r.label ?? r.key}
                {r.sub ? <small>{r.sub}</small> : null}
              </span>
              <span className="an-bars__n"><Value n={r.value} unit={unit} format={format} /></span>
            </span>
            <span className="an-bars__track" aria-hidden="true">
              <span className="an-bars__fill" style={{ width: `${width}%` }} />
            </span>
          </>
        );
        return (
          <li key={r.key} className={isPicked ? 'is-picked' : undefined}>
            {onPick && r.pickable !== false ? (
              <button type="button" className="an-bars__row" aria-pressed={isPicked} onClick={() => onPick(r.key)}>{inner}</button>
            ) : (
              <div className="an-bars__row">{inner}</div>
            )}
          </li>
        );
      })}
    </ul>
    {cut ? (
      <button type="button" className="an-bars__more ui" onClick={() => setAll(true)}>Show all {rows.length}{more ? ` ${more}` : ''}</button>
    ) : null}
    </>
  );
}
