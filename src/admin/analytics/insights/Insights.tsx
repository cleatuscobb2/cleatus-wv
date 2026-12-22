// What to do next: plain suggestions, each tagged Working, Fix or Idea, and a way to the page it means.
import { Panel } from '../ui/Panel.tsx';
import { useReducedMotion } from '../ui/hooks.ts';
import { useAnalytics } from '../store.tsx';
import { validSelection } from '../selection.ts';
import type { Insight } from '../types.ts';

const TAG: Record<Insight['tone'], { word: string; icon: string }> = {
  good: { word: 'Working', icon: '✓' },
  fix: { word: 'Fix', icon: '!' },
  idea: { word: 'Idea', icon: '~' },
};

export default function Insights() {
  const { data, view, dispatch } = useAnalytics();
  const reduced = useReducedMotion();
  if (!data) return null;
  const list = Array.isArray(data.insights) ? data.insights : [];

  const open = (path: string) => {
    const sel = validSelection('page', path);
    if (!sel) return;
    // Already the selection: picking it again would clear it, so bring its detail back into view instead.
    if (view.sel?.kind === 'page' && view.sel.key === path) {
      document.querySelector('[data-panel="detail"]')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
      return;
    }
    dispatch({ type: 'select', sel });
  };

  return (
    <Panel id="insights" title="What to do next"
      note={list.length ? null : 'Suggestions appear once a page has about 15 measured visits.'}>
      {list.length ? (
        <ul className="an-insights">
          {list.map((i, n) => {
            const tag = TAG[i.tone] ?? TAG.idea;
            const canOpen = !!i.path && !!validSelection('page', i.path);
            return (
              <li key={n} className={`an-insight an-insight--${i.tone}`}>
                <p className="an-insight__tag ui">
                  <span className="an-insight__icon" aria-hidden="true">{tag.icon}</span>
                  {tag.word}
                </p>
                <div className="an-insight__body">
                  <h3 className="an-insight__title ui">{i.title}</h3>
                  <p className="an-insight__detail">{i.detail}</p>
                  {canOpen ? (
                    <button type="button" className="an-insight__open ui" onClick={() => open(i.path!)}>Open its click map</button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : null}
    </Panel>
  );
}
