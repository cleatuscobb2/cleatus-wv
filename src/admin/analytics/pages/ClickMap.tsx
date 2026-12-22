// One page under its readers' clicks, ported from the old page's click map.
// The real page loads in a sandboxed frame (no scripts, so it can't count itself or go
// anywhere), scaled to the stage; a canvas on top draws the clicks and how far readers got.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { useTooltip } from '../ui/Tooltip.tsx';
import { VIZ } from '../palette.ts';
import { fmt } from '../format.ts';
import type { PageDetail } from '../types.ts';
import { DEVICES, GRID, VIEWPORTS, clicksNear, depthBands, previewDoc } from './clickmap.ts';
import type { Device } from './clickmap.ts';

export type Layer = 'clicks' | 'scroll' | 'both';
type Cell = { x: number; y: number; n: number };
type Band = { from: number; to: number; reached: number };

export const DEVICE_LABEL: Record<Device, string> = { phone: 'Phone', tablet: 'Tablet', desktop: 'Computer' };
export const deviceNoun = (d: Device) => (d === 'desktop' ? 'a computer' : `a ${d}`);
const LAYERS: [Layer, string][] = [['clicks', 'Clicks'], ['scroll', 'How far they read'], ['both', 'Both']];
// VIZ.hot as r,g,b: the semantic heat on the light page preview.
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(',');
const HEAT = rgb(VIZ.hot);
const TALL = 4000;
// The panel ground, as r,g,b, for the canvas's depth shading.
const GROUND = rgb(VIZ.ground);

/** The element's width, measured with a callback ref so it works for an element that mounts late. */
function useBoxWidth(): [(el: HTMLDivElement | null) => void, number] {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, width];
}

function Segment<T extends string>({ name, options, value, onChange }: {
  name: string; options: [T, string][]; value: T; onChange(v: T): void;
}) {
  return (
    <div className="an-seg" role="group" aria-label={name}>
      {options.map(([v, text]) => (
        <button key={v} type="button" className="ui" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

export function ClickMap({ path, title, heat, depth, device, onDevice }: {
  path: string; title: string; heat: PageDetail['heat']; depth: Record<number, number> | null;
  device: Device; onDevice(d: Device): void;
}) {
  const [layer, setLayer] = useState<Layer>('clicks');
  const [stageRef, stageW] = useBoxWidth();
  const cells = useMemo(() => (heat?.[device] ?? []).filter((c) => c.n > 0), [heat, device]);
  const bands = useMemo(() => (depth ? depthBands(depth) : []), [depth]);
  const top = useMemo(() => [...cells].sort((a, b) => b.n - a.n).slice(0, 10), [cells]);
  const showClicks = layer !== 'scroll';
  const showDepth = layer !== 'clicks';

  return (
    <div className="an-cm">
      <div className="an-cm__controls">
        <Segment name="Screen" options={DEVICES.map((d) => [d, DEVICE_LABEL[d]] as [Device, string])} value={device} onChange={onDevice} />
        <Segment<Layer> name="Layer" options={LAYERS} value={layer} onChange={setLayer} />
      </div>
      <p className="an-note">
        The real page, drawn with readers' clicks on top. Positions are close rather than exact, because a page can change height as photos load. Maps and search are blank here because the preview runs no scripts.
      </p>
      {showClicks && !cells.length ? <p className="an-empty">No clicks counted on {deviceNoun(device)} yet.</p> : null}
      {showDepth && !bands.length ? <p className="an-empty">No reading depth counted for this page yet.</p> : null}
      {showClicks && cells.length ? (
        <p className="an-cm__legend ui"><span className="an-cm__swatch" aria-hidden="true" />Brighter red means more clicks</p>
      ) : null}
      <div ref={stageRef} className="an-cm__stage">
        {stageW > 0 ? (
          <Stage key={`${path}|${device}`} path={path} title={title} width={VIEWPORTS[device]} room={stageW}
            cells={showClicks ? cells : NO_CELLS} bands={showDepth ? bands : NO_BANDS} />
        ) : null}
      </div>
      {cells.length ? (
        <details className="an-tv an-cm__table">
          <summary className="ui">Table view</summary>
          <table>
            <caption className="an-note">Where the most clicks on {deviceNoun(device)} land, as a share of the page's width and height.</caption>
            <thead><tr><th scope="col" className="ui is-n">Clicks</th><th scope="col" className="ui is-n">Across</th><th scope="col" className="ui is-n">Down the page</th></tr></thead>
            <tbody>
              {top.map((c) => (
                <tr key={`${c.x}:${c.y}`}>
                  <td className="mono">{fmt(c.n)}</td>
                  <td className="mono">{Math.round(((c.x + 0.5) / GRID.cols) * 100)}%</td>
                  <td className="mono">{Math.round(((c.y + 0.5) / GRID.rows) * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      ) : null}
    </div>
  );
}

// Each page's HTML is read once per visit to this page, whichever screen it is shown at.
// Only a good read is kept: a failure (or an error page) is tried again next time the page is shown.
const docs = new Map<string, Promise<string | null>>();
function pageDoc(path: string): Promise<string | null> {
  let p = docs.get(path);
  if (!p) {
    p = fetch(path, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((html) => previewDoc(html, path), () => { docs.delete(path); return null; });
    docs.set(path, p);
  }
  return p;
}
const NO_CELLS: Cell[] = [];
const NO_BANDS: Band[] = [];

function Stage({ path, title, width, room, cells, bands }: {
  path: string; title: string; width: number; room: number; cells: Cell[]; bands: Band[];
}) {
  const tip = useTooltip();
  const frame = useRef<HTMLIFrameElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [height, setHeight] = useState(900);
  const [loads, setLoads] = useState(0);
  // undefined while reading; null if it couldn't be read, when the frame loads the page itself.
  const [doc, setDoc] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    pageDoc(path).then((d) => { if (live) setDoc(d); });
    return () => { live = false; };
  }, [path]);
  // The window's own scrollbar takes room from the page drawn inside it.
  const win = useRef<HTMLDivElement>(null);
  const [gutter, setGutter] = useState(0);
  useLayoutEffect(() => {
    const el = win.current;
    if (el) setGutter(Math.max(0, el.offsetWidth - el.clientWidth));
  });
  const scale = Math.max(0.05, Math.min(1, (room - gutter - 2) / width));

  const draw = useCallback(() => {
    const f = frame.current, cv = canvas.current;
    if (!f || !cv) return;
    const doc = f.contentDocument;
    const measure = () => Math.min(20000, Math.max(doc?.documentElement?.scrollHeight ?? 900, doc?.body?.scrollHeight ?? 900));
    const first = measure();
    f.style.height = `${first}px`;
    // A page sized to the window would grow with the frame; keep the first height if so.
    let h = measure();
    if (h > first * 1.5) { h = first; f.style.height = `${first}px`; if (doc?.documentElement) doc.documentElement.style.overflow = 'hidden'; }
    setHeight(h);
    cv.width = width;
    cv.height = h;
    const g = cv.getContext('2d');
    if (!g) return;
    g.clearRect(0, 0, width, h);
    for (const b of bands) {
      // Shade by how many readers never got this far.
      g.fillStyle = `rgba(${GROUND},${((100 - b.reached) / 100) * 0.6})`;
      g.fillRect(0, b.from * h, width, (b.to - b.from) * h);
    }
    if (cells.length) {
      const most = Math.max(...cells.map((c) => c.n));
      const r = Math.max(20, width / 40);
      for (const c of cells) {
        const x = ((c.x + 0.5) / GRID.cols) * width;
        const y = ((c.y + 0.5) / GRID.rows) * h;
        const a = 0.25 + 0.65 * Math.sqrt(c.n / most);
        const glow = g.createRadialGradient(x, y, 0, x, y, r);
        glow.addColorStop(0, `rgba(${HEAT},${a})`);
        glow.addColorStop(1, `rgba(${HEAT},0)`);
        g.fillStyle = glow;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    }
  }, [width, cells, bands]);

  // Draw on load, then again as photos arrive and change the page's height.
  useEffect(() => {
    if (!loads) return;
    draw();
    const a = setTimeout(draw, 1500), b = setTimeout(draw, 5000);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, [loads, draw]);

  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!cells.length) return;
    const box = e.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const px = ((e.clientX - box.left) / box.width) * GRID.cols;
    const py = ((e.clientY - box.top) / box.height) * GRID.rows;
    const n = clicksNear(cells, px, py, height > TALL);
    if (!n) { tip.hide(); return; }
    tip.show({ x: e.clientX, y: e.clientY }, <><strong>{fmt(n)}</strong> {n === 1 ? 'click here' : 'clicks here'}</>);
  };

  return (
    <div ref={win} className="an-cm__window">
      <div className="an-cm__sizer" style={{ height: height * scale, width: width * scale }}>
        <div className="an-cm__inner" style={{ width, height, transform: `scale(${scale})` }}>
          {doc !== undefined ? (
            <iframe ref={frame} {...(doc === null ? { src: path } : { srcDoc: doc })} title={`Preview of ${title}`}
              sandbox="allow-same-origin" tabIndex={-1} scrolling="no" style={{ width, height: 900 }}
              onLoad={() => setLoads((n) => n + 1)} />
          ) : null}
          <canvas ref={canvas} className="an-cm__canvas" style={{ width, height }} aria-hidden="true"
            onPointerMove={onMove} onPointerLeave={() => tip.hide()} />
        </div>
        <div className="an-cm__marks" aria-hidden="true">
          {bands.map((b) => (
            <div key={b.to} className="an-cm__mark" style={{ top: b.to * height * scale }}>
              <span>{b.reached}% reached {Math.round(b.to * 100)}% of the page</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
