import type { Days } from './selection.ts';

export function fmt(n: number): string {
  return Math.round(n).toLocaleString('en-US');
}
export function compact(n: number): string {
  if (n < 10000) return fmt(n);
  if (n < 1e6) return (n / 1e3).toFixed(1) + 'K';
  return (n / 1e6).toFixed(1) + 'M';
}
export function dur(secs: number): string {
  const s = Math.round(secs);
  if (!(s > 0)) return '–';
  if (s < 60) return s + 's';
  const m = Math.floor(s / 60), r = s % 60;
  return r ? `${m}m ${r}s` : `${m}m`;
}
export function pct(a: number, b: number): number {
  return b > 0 ? Math.round((a / b) * 100) : 0;
}

export type Change = { dir: 'up' | 'down' | 'same'; pct: number } | { dir: 'new' } | { dir: 'none' };
export function change(now: number, before: number): Change {
  if (before <= 0) return now > 0 ? { dir: 'new' } : { dir: 'none' };
  const p = Math.round((Math.abs(now - before) / before) * 100);
  if (p === 0) return { dir: 'same', pct: 0 };
  return { dir: now > before ? 'up' : 'down', pct: p };
}
export function changeText(c: Change, days: Days): string {
  if (c.dir === 'none') return '';
  if (c.dir === 'new') return 'New this period';
  const span = days === 365 ? 'the year' : `the ${days} days`;
  const mark = c.dir === 'up' ? '▲' : c.dir === 'down' ? '▼' : '=';
  return `${mark} ${c.pct}% vs ${span} before`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function parts(day: string): { d: number; m: number } {
  const t = new Date(day + 'T12:00:00Z'); // noon UTC, so no zone moves the date
  return { d: t.getUTCDate(), m: t.getUTCMonth() };
}
export function dayLabel(day: string): string {
  const { d, m } = parts(day);
  return `${d} ${MONTHS[m]}`;
}
export function rangeLabel(a: string, b: string): string {
  if (a === b) return dayLabel(a);
  const x = parts(a), y = parts(b);
  return x.m === y.m ? `${x.d}–${y.d} ${MONTHS[y.m]}` : `${dayLabel(a)} – ${dayLabel(b)}`;
}

function names(type: 'region' | 'language'): Intl.DisplayNames | null {
  try { return new Intl.DisplayNames(['en'], { type }); } catch { return null; }
}
const regions = names('region');
const languages = names('language');
export function countryName(cc: string): string {
  if (cc === 'XX') return 'Unknown';
  try { const n = regions?.of(cc); return !n || n === 'Unknown Region' ? cc : n; } catch { return cc; }
}
export function langName(code: string): string {
  try { return languages?.of(code) || code; } catch { return code; }
}
export function sourceName(key: string): string {
  return key === '(direct)' ? 'Direct or unknown' : key;
}

export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  let cut = text.slice(0, Math.max(0, max - 1));
  const sp = cut.lastIndexOf(' ');
  if (sp >= 0 && sp >= cut.length - 8) cut = cut.slice(0, sp);
  return cut.trimEnd() + '…';
}
