/**
 * The one store every panel reads: the view (period, selection, zoom) kept in the
 * URL hash, the overview for the period, and the selection's own series and page
 * detail. Every load goes through a gate, so a late answer to an earlier pick is
 * dropped. Data in hand stays on screen while a reload runs.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { decodeHash, encodeHash, reduce } from './selection.ts';
import type { Action, Sel, View } from './selection.ts';
import { selectionLabel } from './scope.ts';
import { countryName } from './format.ts';
import { loadMessage, makeGate } from './data.ts';
import type { Source } from './data.ts';
import type { AnalyticsData, PageDetail, Series } from './types.ts';

/**
 * The selection's own numbers. `for` names the selection the last finished load was for
 * (null with no selection), whether it succeeded or failed. While a new pick or period
 * loads, `loading` is true and the previous `series` stays on screen: check `for` (and the
 * series' own key and length, as seriesState does) before drawing it under a badge.
 * A failed load clears `series` and `page` and sets `error`.
 */
export interface SelData { series: Series | null; page: PageDetail | null; loading: boolean; error: string | null; for: Sel | null }
export interface Store {
  view: View; dispatch(a: Action): void; data: AnalyticsData | null; loading: boolean; error: string | null; retry(): void;
  sel: SelData; source: Source; titleOf(path: string): string; label(sel: Sel): string;
}

const Ctx = createContext<Store | null>(null);
const NO_SEL: SelData = { series: null, page: null, loading: false, error: null, for: null };
const message = loadMessage;

export function AnalyticsProvider({ source, children }: { source: Source; children: ReactNode }) {
  const [view, dispatch] = useReducer(reduce, undefined, () => decodeHash(location.hash));
  const viewRef = useRef(view);
  viewRef.current = view;

  // The hash follows the view; a typed or pasted hash replaces it.
  useEffect(() => {
    const h = encodeHash(view);
    if (location.hash.replace(/^#/, '') !== h) history.replaceState(null, '', '#' + h);
  }, [view]);
  useEffect(() => {
    const onHash = () => {
      const next = decodeHash(location.hash);
      if (encodeHash(next) !== encodeHash(viewRef.current)) dispatch({ type: 'replace', view: next });
      // A pasted hash that changes nothing still shows what the page made of it.
      else if (location.hash.replace(/^#/, '') !== encodeHash(next)) history.replaceState(null, '', '#' + encodeHash(next));
    };
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  const [tick, setTick] = useState(0);
  const retry = useCallback(() => setTick((t) => t + 1), []);

  // The overview, for the period.
  const overviewGate = useRef(makeGate()).current;
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const id = overviewGate.next();
    setLoading(true);
    source.overview(view.days).then(
      (d) => { if (overviewGate.current(id)) { setData(d); setError(null); setLoading(false); } },
      (e) => { if (overviewGate.current(id)) { setError(message(e)); setLoading(false); } },
    );
  }, [source, view.days, tick, overviewGate]);

  // The selection's own numbers: its daily series, and for a page its detail too.
  const selGate = useRef(makeGate()).current;
  const [sel, setSel] = useState<SelData>(NO_SEL);
  const selKind = view.sel?.kind ?? null;
  const selKey = view.sel?.key ?? null;
  useEffect(() => {
    const id = selGate.next();
    if (!selKind || selKey === null) { setSel(NO_SEL); return; }
    const s: Sel = { kind: selKind, key: selKey };
    setSel((prev) => ({ ...prev, page: selKind === 'page' ? prev.page : null, loading: true, error: null }));
    Promise.all([source.series(s, view.days), selKind === 'page' ? source.page(selKey, view.days) : Promise.resolve(null)]).then(
      ([series, page]) => { if (selGate.current(id)) setSel({ series, page, loading: false, error: null, for: s }); },
      // A failed pick must not leave the previous pick's numbers under the new badge.
      (e) => { if (selGate.current(id)) setSel({ series: null, page: null, loading: false, error: message(e), for: s }); },
    );
  }, [source, selKind, selKey, view.days, tick, selGate]);

  const titles = data?.titles;
  const titleOf = useCallback((path: string) => titles?.[path] ?? path, [titles]);
  const label = useCallback((s: Sel) => selectionLabel(s, titleOf, countryName), [titleOf]);

  const store = useMemo<Store>(
    () => ({ view, dispatch, data, loading, error, retry, sel, source, titleOf, label }),
    [view, data, loading, error, retry, sel, source, titleOf, label],
  );
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useAnalytics(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useAnalytics needs an AnalyticsProvider above it');
  return s;
}
