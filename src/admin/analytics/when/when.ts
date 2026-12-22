// When readers read: the week as a grid of hours, Monday first. Pure, so it is tested without a page.
import { fmt } from '../format.ts';
import { heatStep } from '../palette.ts';

/** Mon…Sun, as the data's day indexes (0 = Sunday). */
export const DISPLAY_DAYS: readonly number[] = [1, 2, 3, 4, 5, 6, 0];
export const DAY_NAMES: readonly string[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export interface WhenCell { day: number; hour: number; value: number; step: 0 | 1 | 2 | 3 | 4 | 5; label: string }

const at = (hours: number[][], d: number, h: number) => {
  const v = hours?.[d]?.[h];
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0;
};
export const hourText = (h: number) => `${String(h).padStart(2, '0')}:00`;

/** 7 rows in DISPLAY_DAYS order, 24 hours each; steps against the busiest hour. */
export function whenCells(hours: number[][]): WhenCell[][] {
  let top = 0;
  for (const d of DISPLAY_DAYS) for (let h = 0; h < 24; h++) top = Math.max(top, at(hours, d, h));
  return DISPLAY_DAYS.map((day) => Array.from({ length: 24 }, (_, hour) => {
    const value = at(hours, day, hour);
    return { day, hour, value, step: heatStep(value, top), label: `${DAY_NAMES[day]} ${hourText(hour)}, ${fmt(value)} ${value === 1 ? 'view' : 'views'}` };
  }));
}

/** The busiest hour; the first in display order on a tie; null when nothing is counted. */
export function peakCell(hours: number[][]): WhenCell | null {
  let best: WhenCell | null = null;
  for (const row of whenCells(hours)) for (const c of row) if (c.value > 0 && (!best || c.value > best.value)) best = c;
  return best;
}
