// The click map's plain logic: viewport widths, which device to open on, hover counts and depth bands.
import type { PageDetail } from '../types.ts';

export const VIEWPORTS = { phone: 390, tablet: 820, desktop: 1280 } as const;
export type Device = keyof typeof VIEWPORTS;
export const DEVICES: Device[] = ['phone', 'tablet', 'desktop'];

// Copied from the old hand-built analytics script (retired in the rework).
export const KIND_LABEL: Record<string, string> = {
  link: 'Link', out: 'Outside link', ui: 'Button', photo: 'Photo', instagram: 'Instagram photo', map: 'Map', dead: 'Nothing there', 'dead-photo': "Photo that doesn't open",
};

/** The click grid the tracker records: 50 columns across, 200 rows down the page. */
export const GRID = { cols: 50, rows: 200 } as const;

type Cell = { x: number; y: number; n: number };
const total = (cells: Cell[] | undefined) => (cells ?? []).reduce((s, c) => s + (c.n > 0 ? c.n : 0), 0);

/** The device with the most clicks; ties (and nothing at all) prefer phone, then tablet. */
export function defaultDevice(heat: PageDetail['heat']): Device {
  let best: Device = 'phone';
  let top = -1;
  for (const d of DEVICES) {
    const n = total(heat?.[d]);
    if (n > top) { best = d; top = n; }
  }
  return best;
}

/** Clicks in the cells around a point given in grid units. A tall page counts a shorter span down. */
export function clicksNear(cells: Cell[], px: number, py: number, tall: boolean): number {
  const dy = tall ? 1.5 : 3;
  let n = 0;
  for (const c of cells) if (Math.abs(c.x + 0.5 - px) < 1.5 && Math.abs(c.y + 0.5 - py) < dy) n += c.n;
  return n;
}

/** Bands down the page (fractions 0–1), each with the share of readers who reached its lower edge. */
export function depthBands(depth: Record<number, number>): { from: number; to: number; reached: number }[] {
  const marks = Object.keys(depth).map(Number).filter((b) => b > 0 && b <= 100).sort((a, b) => a - b);
  return marks.map((b, i) => ({ from: i ? marks[i - 1] / 100 : 0, to: b / 100, reached: Number.isFinite(depth[b]) ? depth[b] : 0 }));
}

/**
 * The page's HTML for the preview frame, without its scripts. The frame is sandboxed
 * without scripts anyway; dropping them keeps the console free of a "blocked script"
 * error per script, and the base keeps the page's relative links and photos working.
 */
export function previewDoc(html: string, path: string): string {
  const base = `<base href="${path.replace(/[&"<>]/g, '')}">`;
  const out = html
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<link\b[^>]*\brel=["']?modulepreload["']?[^>]*>/gi, '');
  return /<head\b[^>]*>/i.test(out) ? out.replace(/<head\b[^>]*>/i, (m) => m + base) : base + out;
}
