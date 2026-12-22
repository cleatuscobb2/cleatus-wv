// Readers and their devices: first and returning visits, and short ranked lists. Readers are counted, never followed.
import type { ReactNode } from 'react';
import { Panel } from '../ui/Panel.tsx';
import { Bars } from '../ui/Bars.tsx';
import { useAnalytics } from '../store.tsx';
import { dur, fmt, langName } from '../format.ts';
import { GAP_NAMES, GAP_ORDER, VISIT_ORDER, inOrder } from './panel-data.ts';
import type { BarRow, Row } from '../types.ts';

const TOP = 5;
// One word for each screen class, as in the click map: a desktop is a "Computer".
const SCREEN: Record<string, string> = { phone: 'Phone', tablet: 'Tablet', desktop: 'Computer' };
const NONE = 'Nothing counted yet.';
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const top = (rows: Row[]): BarRow[] => rows;

function Mini({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <div className="an-mini">
      <h3 className="an-more__h ui">{title}</h3>
      {note ? <p className="an-note">{note}</p> : null}
      {children}
    </div>
  );
}

export default function People() {
  const { data } = useAnalytics();
  if (!data) return null;
  const d = data;
  const visits = d.returning + d.fresh;
  const gaps = inOrder(d.gaps, GAP_ORDER).map((g) => ({ ...g, label: GAP_NAMES[g.key] }));
  const counts = inOrder(d.visitCounts, VISIT_ORDER).map((g) => ({ ...g, label: `${g.key} ${g.key === '1' ? 'visit' : 'visits'}` }));
  const anyGap = gaps.some((g) => g.value > 0);
  const anyCount = counts.some((g) => g.value > 0);
  const lists = [d.devices, d.browsers, d.systems, d.widths, d.screens, d.languages, d.colorScheme];
  if (!(visits > 0) && !(d.pagesPerVisit > 0) && !anyGap && !anyCount && lists.every((l) => !l.length)) {
    return (
      <Panel id="people" title="Readers and their devices">
        <p className="an-empty">No readers counted yet.</p>
      </Panel>
    );
  }

  return (
    <Panel id="people" title="Readers and their devices">
      {visits > 0 || d.pagesPerVisit > 0 ? (
        <p className="readout an-people__readout">
          <span><b className="mono">{fmt(d.fresh)}</b> first visits</span>
          <span><b className="mono">{fmt(d.returning)}</b> returning visits</span>
          <span><b className="mono">{d.pagesPerVisit ? String(d.pagesPerVisit) : '–'}</b> pages per visit</span>
        </p>
      ) : (
        <p className="an-empty">No visits counted yet.</p>
      )}
      <div className="an-minis">
        <Mini title="How long since their last visit" note="Reported by the reader's own browser as a rough range. No visitor can be followed.">
          {anyGap ? <Bars rows={gaps} /> : <p className="an-empty">{NONE}</p>}
        </Mini>
        <Mini title="How many visits so far">
          {anyCount ? <Bars rows={counts} /> : <p className="an-empty">{NONE}</p>}
        </Mini>
        <Mini title="Device"><Bars rows={top(d.devices)} limit={TOP} more="devices" empty={NONE} /></Mini>
        <Mini title="Browser"><Bars rows={top(d.browsers)} limit={TOP} more="browsers" empty={NONE} /></Mini>
        <Mini title="System"><Bars rows={top(d.systems)} limit={TOP} more="systems" empty={NONE} /></Mini>
        <Mini title="Time by screen" note="Average active time on a page.">
          <Bars limit={TOP} more="screens" rows={d.widths.map((w) => ({ key: w.key, value: w.avgSecs, label: SCREEN[w.key] ?? cap(w.key), sub: `${fmt(w.value)} views` }))}
            format={dur} empty={NONE} />
        </Mini>
        <Mini title="Screen size"><Bars rows={top(d.screens)} limit={TOP} more="screen sizes" empty={NONE} /></Mini>
        <Mini title="Language">
          <Bars rows={top(d.languages).map((l) => ({ ...l, label: langName(l.key) }))} limit={TOP} more="languages" empty={NONE} />
        </Mini>
        <Mini title="Light or dark" note="What the reader's device prefers.">
          <Bars rows={top(d.colorScheme).map((c) => ({ ...c, label: c.key === 'dark' ? 'Dark' : 'Light' }))} empty={NONE} />
        </Mini>
      </div>
    </Panel>
  );
}
