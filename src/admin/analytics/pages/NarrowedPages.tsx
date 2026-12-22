// A country's pages: what readers there read. Shown only while a country is selected.
import { Panel } from '../ui/Panel.tsx';
import { Bars } from '../ui/Bars.tsx';
import { useAnalytics } from '../store.tsx';
import { validSelection } from '../selection.ts';
import { dayLabel } from '../format.ts';

export default function NarrowedPages() {
  const { data, view, dispatch, label, titleOf } = useAnalytics();
  const sel = view.sel;
  const name = sel ? label(sel) : 'this selection';
  const list = sel?.kind === 'country' ? data?.countryPages[sel.key] ?? [] : [];
  const rows = list.map((r) => ({ key: r.key, value: r.value, label: titleOf(r.key), sub: data?.tripOf[r.key] }));
  const pick = (path: string) => {
    const s = validSelection('page', path);
    if (s) dispatch({ type: 'select', sel: s });
  };
  return (
    <Panel id="narrowedPages" title={`What readers in ${name} read`}
      note={data?.measuredSince && rows.length ? `Counted since ${dayLabel(data.measuredSince)}.` : undefined}>
      <Bars rows={rows} onPick={pick} empty={`Nothing counted for ${name} in this period.`} />
    </Panel>
  );
}
