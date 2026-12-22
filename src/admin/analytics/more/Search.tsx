// What readers type into the site's search, and which searches found nothing. Search terms are text, never HTML.
import { useState } from 'react';
import { Panel } from '../ui/Panel.tsx';
import { useAnalytics } from '../store.tsx';
import { fmt } from '../format.ts';

const FIRST = 15;

export default function Search() {
  const { data } = useAnalytics();
  const all = data?.searches ?? [];
  const [more, setMore] = useState(false);
  // The first 15 keep the panel level with its neighbours; the rest are a press away.
  const searches = more ? all : all.slice(0, FIRST);
  return (
    <Panel id="search" title="What they search for"
      note={'Words typed into the site\'s search. Ones that found nothing are things readers wanted and didn\'t find.'}>
      {all.length ? (
        <table className="an-search">
          <thead>
            <tr><th scope="col">Search</th><th scope="col" className="is-n">Times</th><th scope="col" className="is-n">No results</th></tr>
          </thead>
          <tbody>
            {searches.map((s) => (
              <tr key={s.q}>
                <td>{s.q}</td>
                <td className="is-n mono">{fmt(s.value)}</td>
                <td className="is-n">
                  {s.zero > 0 ? (
                    <span className="an-search__none">
                      <span className="an-search__icon" aria-hidden="true">!</span>
                      <span className="mono">{fmt(s.zero)}</span>
                      <span className="an-search__label">found nothing</span>
                    </span>
                  ) : <span className="mono an-search__dash" aria-label="none">–</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {!more && all.length > FIRST ? (
        <button type="button" className="an-btn ui an-search__more" onClick={() => setMore(true)}>Show all {all.length} searches</button>
      ) : null}
      {!all.length ? (
        <p className="an-empty">No searches counted yet.</p>
      ) : null}
    </Panel>
  );
}
