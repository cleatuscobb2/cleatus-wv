import type { Days } from './selection.ts';

// A count that isn't a number shows as '–', never 'NaN' or 'Infinity'.
export function fmt(n: number): string {
  if (!Number.isFinite(n)) return '–';
  return Math.round(n).toLocaleString('en-US');
}
function oneDecimal(v: number, unit: string): string {
  const s = v.toFixed(1);
  return (s.endsWith('.0') ? s.slice(0, -2) : s) + unit;
}
export function compact(n: number): string {
  if (!Number.isFinite(n)) return '–';
  if (Math.abs(n) < 10000) return fmt(n);
  // 999,950 rounds to 1000.0K; show it as 1M instead.
  if (Math.abs(n) < 1e6 && Math.abs(Number((n / 1e3).toFixed(1))) < 1000) return oneDecimal(n / 1e3, 'K');
  return oneDecimal(n / 1e6, 'M');
}
export function dur(secs: number): string {
  const s = Math.round(secs);
  if (!(s > 0)) return '–';
  if (s < 60) return s + 's';
  if (s >= 3600) {
    // From an hour up the seconds say nothing: 13h 34m.
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return m ? `${h}h ${m}m` : `${h}h`;
  }
  const m = Math.floor(s / 60), r = s % 60;
  return r ? `${m}m ${r}s` : `${m}m`;
}
/** A number with its unit: "41%" sits tight, a word unit gets a space ("12 sec"). */
export function withUnit(n: string, unit: string): string {
  const u = unit.trim();
  if (!u) return n;
  return u.startsWith('%') ? n + u : `${n} ${u}`;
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
/** A period as its button names it: "1 day", "30 days", "1 year". */
export function periodName(days: Days): string {
  return days === 365 ? '1 year' : days === 1 ? '1 day' : `${days} days`;
}
/** A period as the end of a sentence: "in the last 30 days", "on this day". */
export function inPeriod(days: number): string {
  return days === 1 ? 'on this day' : `in the last ${days} days`;
}
/** Shown wherever a single day is named. It must say what TIME_ZONE in ../readers.ts says; format.test.ts holds the two together. */
export const DAY_NOTE = 'A day here runs midnight to midnight, Pacific time.';

export function changeText(c: Change, days: Days): string {
  if (c.dir === 'none') return '';
  if (c.dir === 'new') return days === 1 ? 'New on this day' : 'New this period';
  const span = days === 365 ? 'the year' : days === 1 ? 'the day' : `the ${days} days`;
  const mark = c.dir === 'up' ? '▲' : c.dir === 'down' ? '▼' : '=';
  return `${mark} ${c.pct}% vs ${span} before`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function parts(day: string): { d: number; m: number; y: number } {
  const t = new Date(day + 'T12:00:00Z'); // noon UTC, so no zone moves the date
  return { d: t.getUTCDate(), m: t.getUTCMonth(), y: t.getUTCFullYear() };
}
export function dayLabel(day: string): string {
  const { d, m } = parts(day);
  return `${d} ${MONTHS[m]}`;
}
/** The day before `day`, as the same kind of string. */
export function dayBefore(day: string): string {
  return new Date(Date.parse(day + 'T12:00:00Z') - 86_400_000).toISOString().slice(0, 10);
}
export function rangeLabel(a: string, b: string): string {
  if (a === b) return dayLabel(a);
  const x = parts(a), y = parts(b);
  if (x.y !== y.y) return `${dayLabel(a)} ${x.y} – ${dayLabel(b)} ${y.y}`;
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
