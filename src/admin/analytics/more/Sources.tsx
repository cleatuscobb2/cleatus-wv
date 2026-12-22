/**
 * Where readers come from. Picking a referrer selects that source, and the landings
 * below switch to where its visits start. With a page selected, it shows what came
 * just before that page instead.
 */
import { Panel } from '../ui/Panel.tsx';
import { Bars } from '../ui/Bars.tsx';
import { useAnalytics } from '../store.tsx';
import { sourceName } from '../format.ts';
import { cameFromRows } from './panel-data.ts';
import { validSelection } from '../selection.ts';
import type { BarRow, Row } from '../types.ts';

const LIMIT = 10;
const LANDINGS = 8;

export default function Sources() {
  const { data, view, dispatch, sel, titleOf } = useAnalytics();
  if (!data) return null;
  const s = view.sel;

  if (s?.kind === 'page') {
    // sel.page can still be an earlier page's while the new one loads: never draw it as this one's.
    const forThis = sel.for?.kind === 'page' && sel.for.key === s.key;
    const mine = forThis && sel.page && sel.page.path === s.key && !sel.loading && !sel.error ? sel.page : null;
    return (
      <Panel id="sources" title="Where readers come from" note="The site or page each view of this page came from.">
        <h3 className="an-more__h ui">Came from</h3>
        {mine ? (
          <Bars rows={cameFromRows(mine, titleOf)} empty="Nothing counted for this page yet." />
        ) : (
          <p className={sel.error ? 'an-empty an-more__error' : 'an-empty'} role={sel.error ? 'alert' : undefined}>
            {sel.error ?? 'Reading the numbers…'}
          </p>
        )}
      </Panel>
    );
  }

  const picked = s?.kind === 'source' ? s.key : null;
  // Only keys the store and the server accept can be picked; any other row stays plain text.
  const pickSource = (key: string) => dispatch({ type: 'select', sel: { kind: 'source', key } });
  const pickPage = (key: string) => dispatch({ type: 'select', sel: { kind: 'page', key } });
  const pageRows = (rows: Row[]): BarRow[] => rows.map((r) => ({ ...r, label: titleOf(r.key), pickable: validSelection('page', r.key) !== null }));
  const refs: BarRow[] = data.referrers.map((r) => ({ ...r, label: sourceName(r.key), pickable: validSelection('source', r.key) !== null }));
  const landings = picked !== null ? pageRows(data.referrerLandings[picked] ?? []) : pageRows(data.landingPages);
  const utm: BarRow[] = data.utm.map((u) => {
    const bar = u.key.indexOf('|');
    const source = bar < 0 ? u.key : u.key.slice(0, bar);
    const campaign = bar < 0 ? '' : u.key.slice(bar + 1);
    return { key: u.key, value: u.value, label: source || 'No source', sub: campaign || undefined };
  });

  if (!refs.length && !landings.length && !utm.length) {
    return (
      <Panel id="sources" title="Where readers come from">
        <p className="an-empty">No visits counted yet.</p>
      </Panel>
    );
  }
  return (
    <Panel id="sources" title="Where readers come from" note="The site each view arrived from. Pick one to see where it lands.">
      <Bars rows={refs} onPick={pickSource} picked={picked} limit={LIMIT} more="referrers"
        empty="No visits counted yet." />
      <h3 className="an-more__h ui">
        {picked !== null ? `Where visits from ${sourceName(picked)} start` : 'Where visits start'}
      </h3>
      <Bars rows={landings} onPick={pickPage} limit={LANDINGS} more="landing pages"
        empty={picked !== null ? 'No landings counted for this source in this period.' : 'No landings counted in this period.'} />
      {utm.length ? (
        <>
          <h3 className="an-more__h ui">Campaign links</h3>
          <p className="an-note">Links you tagged with utm_source.</p>
          <Bars rows={utm} />
        </>
      ) : null}
    </Panel>
  );
}
