// Every page: a sortable, filterable table with a sparkline per row. Picking a row selects the page.
import { useMemo, useState } from 'react';
import { Panel } from '../ui/Panel.tsx';
import { useAnalytics } from '../store.tsx';
import { validSelection } from '../selection.ts';
import { COLUMNS, filterPages, sortPages } from './pages-table.ts';
import type { SortKey } from './pages-table.ts';
import { Spark } from './Spark.tsx';

const FIRST = 50;

export default function Pages() {
  const { data, view, dispatch, titleOf } = useAnalytics();
  const [sort, setSort] = useState<SortKey>('views');
  const [desc, setDesc] = useState(true);
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);

  const pages = data?.pages ?? [];
  const rows = useMemo(() => sortPages(filterPages(pages, q, titleOf), sort, desc), [pages, q, titleOf, sort, desc]);
  const shown = all ? rows : rows.slice(0, FIRST);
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
                    return (
                      // The title button is the keyboard target; a click anywhere on the row does the same.
                      <tr key={p.path} className={isPicked ? 'is-picked' : undefined} aria-current={isPicked ? 'true' : undefined}
                        onClick={() => pick(p.path)}>
                        <th scope="row" className="an-pages__page">
                          <button type="button" className="an-pages__title" aria-pressed={isPicked} title={titleOf(p.path)}>{titleOf(p.path)}</button>
                          <small className="an-pages__sub">{data?.tripOf[p.path] ?? p.path}</small>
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
          {!all && rows.length > FIRST ? (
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
