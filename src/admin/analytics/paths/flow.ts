// Where readers go next: journeys folded into a two-column flow, and its geometry.
import type { Journey, Row } from '../types.ts';

/** Both columns and the links between them. Key '' is "Other pages". */
export interface FlowData { from: Row[]; to: Row[]; links: Journey[] }
export interface FlowNode { side: 'from' | 'to'; key: string; value: number; y: number; h: number }
/** `w` is the band's width where it leaves its from-node, `w1` where it reaches its to-node. */
export interface FlowLink extends Journey { y0: number; y1: number; w: number; w1: number }

const byValue = (a: Row, b: Row) => b.value - a.value || a.key.localeCompare(b.key);

/** The `limit` biggest keys of one side; the focus page is always kept. */
function keep(totals: Map<string, number>, limit: number, focus: string | null): Set<string> {
  const ranked = [...totals].map(([key, value]) => ({ key, value })).sort(byValue);
  const kept = ranked.slice(0, limit).map((r) => r.key);
  if (focus !== null && totals.has(focus) && !kept.includes(focus) && kept.length) kept[kept.length - 1] = focus;
  return new Set(kept);
}

function side(map: Map<string, number>): Row[] {
  const rows = [...map].map(([key, value]) => ({ key, value })).filter((r) => r.key !== '').sort(byValue);
  const other = map.get('');
  if (other) rows.push({ key: '', value: other });
  return rows;
}

const add = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v);

export function flowData(journeys: Journey[], focus: string | null, limit = 7): FlowData {
  const js = journeys.filter((j) => j.value > 0 && (focus === null || j.from === focus || j.to === focus));
  const fromTotals = new Map<string, number>(), toTotals = new Map<string, number>();
  for (const j of js) { add(fromTotals, j.from, j.value); add(toTotals, j.to, j.value); }
  const keepFrom = keep(fromTotals, limit, focus), keepTo = keep(toTotals, limit, focus);

  const from = new Map<string, number>(), to = new Map<string, number>(), links = new Map<string, Journey>();
  for (const j of js) {
    const f = keepFrom.has(j.from) ? j.from : '';
    const t = keepTo.has(j.to) ? j.to : '';
    add(from, f, j.value);
    add(to, t, j.value);
    const id = `${f}\n${t}`;
    const l = links.get(id);
    if (l) l.value += j.value; else links.set(id, { from: f, to: t, value: j.value });
  }
  return { from: side(from), to: side(to), links: [...links.values()].sort((a, b) => b.value - a.value) };
}

function column(rows: Row[], s: FlowNode['side'], height: number, gap: number): FlowNode[] {
  const total = rows.reduce((a, r) => a + r.value, 0);
  const room = Math.max(0, height - gap * (rows.length - 1));
  let y = 0;
  return rows.map((r) => {
    const h = total > 0 ? (r.value / total) * room : 0;
    const n: FlowNode = { side: s, key: r.key, value: r.value, y, h };
    y += h + gap;
    return n;
  });
}

/** Node bars stacked down each side in the data's order, and each link's band at both ends. */
export function flowLayout(d: FlowData, height: number, gap = 6): { nodes: FlowNode[]; links: FlowLink[] } {
  if (!d.links.length) return { nodes: [], links: [] };
  const left = column(d.from, 'from', height, gap);
  const right = column(d.to, 'to', height, gap);
  const fromAt = new Map(left.map((n, i) => [n.key, { n, i }]));
  const toAt = new Map(right.map((n, i) => [n.key, { n, i }]));
  const out: FlowLink[] = d.links.map((l) => ({ ...l, y0: 0, y1: 0, w: 0, w1: 0 }));

  // Leaving a node, the bands are stacked in the order of where they go, so they cross as little as they can.
  for (const n of left) {
    let y = n.y;
    const mine = out.filter((l) => l.from === n.key).sort((a, b) => toAt.get(a.to)!.i - toAt.get(b.to)!.i);
    for (const l of mine) { l.y0 = y; l.w = n.value > 0 ? (l.value / n.value) * n.h : 0; y += l.w; }
  }
  for (const n of right) {
    let y = n.y;
    const mine = out.filter((l) => l.to === n.key).sort((a, b) => fromAt.get(a.from)!.i - fromAt.get(b.from)!.i);
    for (const l of mine) { l.y1 = y; l.w1 = n.value > 0 ? (l.value / n.value) * n.h : 0; y += l.w1; }
  }
  return { nodes: [...left, ...right], links: out };
}

/**
 * The steps to show: every counted step with no page picked; with one, the site's top steps that
 * touch it, plus the page's own "came from" pages (the server's top steps are only the site's 60
 * biggest). The same step counted both ways keeps the larger count. Biggest first.
 */
export function pageJourneys(journeys: Journey[], focus: string | null, cameFrom: Row[] | null): Journey[] {
  if (focus === null) return journeys.filter((j) => j.value > 0);
  const steps = new Map<string, Journey>();
  const add = (j: Journey) => {
    if (!(j.value > 0) || j.from === j.to) return;
    const k = `${j.from}>${j.to}`;
    const had = steps.get(k);
    if (!had || j.value > had.value) steps.set(k, j);
  };
  for (const j of journeys) if (j.from === focus || j.to === focus) add(j);
  for (const c of cameFrom ?? []) add({ from: c.key, to: focus, value: c.value });
  return [...steps.values()].sort((a, b) => b.value - a.value || a.from.localeCompare(b.from));
}
