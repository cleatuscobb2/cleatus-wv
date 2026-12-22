// Every page: a sortable, filterable table with a sparkline per row. Picking a row selects the page.
import { useMemo, useState } from 'react';
import { Panel } from '../ui/Panel.tsx';
import { useAnalytics } from '../store.tsx';
import { validSelection } from '../selection.ts';
import { COLUMNS, filterPages, sortPages } from './pages-table.ts';
import type { SortKey } from './pages-table.ts';
import { Spark } from './Spark.tsx';
import { useMedia } from '../ui/hooks.ts';

// Rows before "Show all": fewer on a phone, where each row is three lines tall.
const FIRST = 50;
const FIRST_PHONE = 20;

export default function Pages() {
  const { data, view, dispatch, titleOf } = useAnalytics();
  const [sort, setSort] = useState<SortKey>('views');
  const [desc, setDesc] = useState(true);
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);

  const pages = data?.pages ?? [];
  const rows = useMemo(() => sortPages(filterPages(pages, q, titleOf), sort, desc), [pages, q, titleOf, sort, desc]);
  const phone = useMedia('(max-width: 559.98px)');
  const first = phone ? FIRST_PHONE : FIRST;
  // A picked page past the cut stays in the list.
  const shown = all ? rows : rows.filter((p, i) => i < first || p.path === (view.sel?.kind === 'page' ? view.sel.key : null));
  const picked = view.sel?.kind === 'page' ? view.sel.key : null;

  const sortBy = (key: SortKey) => {
    if (key === sort) setDesc((d) => !d);
    else { setSort(key); setDesc(true); }
  };
  const pick = (path: string) => {
    const sel = validSelection('page', path);
    if (sel) dispatch({ type: 'select', sel });
  };

  return (
    <Panel id="pages" title="Every page"
      note="Sort by any column; pick a title for its click map. Time, depth and clicks count from when this page goes live.">
      {pages.length ? (
        <>
          <label className="an-pages__filter">
            <span className="an-pages__filter-label ui">Filter pages</span>
            <input type="search" className="an-pages__search" value={q} autoComplete="off" spellCheck={false}
              onChange={(e) => setQ(e.currentTarget.value)} />
          </label>
          {rows.length ? (
            <div className="an-pages__scroll">
              <table className="an-pages__table">
                <thead>
                  <tr>
                    <th scope="col" className="an-pages__page-h ui">Page</th>
                    <th scope="col" className="an-pages__trend ui">Trend</th>
                    {COLUMNS.map((c) => {
                      const on = c.key === sort;
                      return (
                        <th key={c.key} scope="col" className={c.phone ? 'an-pages__num' : 'an-pages__num an-pages__wide'}
                          aria-sort={on ? (desc ? 'descending' : 'ascending') : 'none'}>
                          <button type="button" className="an-pages__sort ui" title={c.title} onClick={() => sortBy(c.key)}>
                            {c.label}
                            <span className="an-pages__arrow" aria-hidden="true">{on ? (desc ? '↓' : '↑') : ''}</span>
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {shown.map((p) => {
                    const isPicked = picked === p.path;
                    // A path the store wouldn't accept stays plain text: no pick, no link.
                    const ok = validSelection('page', p.path) !== null;
                    return (
                      // The title button is the keyboard target; a click anywhere on the row does the same.
                      <tr key={p.path} className={isPicked ? 'is-picked' : undefined} aria-current={isPicked ? 'true' : undefined}
                        onClick={ok ? () => pick(p.path) : undefined}>
                        <th scope="row" className="an-pages__page">
                          {ok ? (
                            <button type="button" className="an-pages__title" aria-pressed={isPicked} title={titleOf(p.path)}>{titleOf(p.path)}</button>
                          ) : (
                            <span className="an-pages__title an-pages__title--plain">{titleOf(p.path)}</span>
                          )}
                          <small className="an-pages__sub">{data?.tripOf[p.path] ?? p.path}</small>
                          {/* On a phone the trend sits under the title instead of in its own column. */}
                          <span className="an-pages__spark-under"><Spark values={data?.spark[p.path]} /></span>
                        </th>
                        <td className="an-pages__trend"><Spark values={data?.spark[p.path]} /></td>
                        {COLUMNS.map((c) => (
                          <td key={c.key} className={c.phone ? 'an-pages__num mono' : 'an-pages__num an-pages__wide mono'}>{c.show(p)}</td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="an-empty">No page matches “{q.trim()}”.</p>
          )}
          {!all && rows.length > first ? (
            <button type="button" className="an-btn ui an-pages__more" onClick={() => setAll(true)}>
              Show all {rows.length} pages
            </button>
          ) : null}
        </>
      ) : (
        <p className="an-empty">No pages counted in this period.</p>
      )}
    </Panel>
  );
}
