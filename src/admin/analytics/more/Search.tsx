// What readers type into the site's search, and which searches found nothing. Search terms are text, never HTML.
import { Panel } from '../ui/Panel.tsx';
import { useAnalytics } from '../store.tsx';
import { fmt } from '../format.ts';

export default function Search() {
  const { data } = useAnalytics();
  const searches = data?.searches ?? [];
  return (
    <Panel id="search" title="What they search for"
      note={'Words typed into the site\'s search. Ones marked "no results" are things readers wanted and didn\'t find.'}>
      {searches.length ? (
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
      ) : (
        <p className="an-empty">No searches counted yet.</p>
      )}
    </Panel>
  );
}
