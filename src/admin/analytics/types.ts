// Types shared by every analytics module. Type-only: nothing here reaches the browser bundle.
import type { Overview, Insight } from '../pulse.ts';

export type { Overview, PageDetail, PageRow, Insight } from '../pulse.ts';
export type { VercelResult } from '../vercel-analytics.ts';
export type { Series, SeriesPoint, SeriesKind } from '../series.ts';

export interface AnalyticsData extends Overview {
  spark: Record<string, number[]>; // path -> at most 30 points, oldest first
  insights: Insight[];
  titles: Record<string, string>;
  tripOf: Record<string, string>;
  entryCount: number;
  fixture?: string;
}
export type Row = { key: string; value: number };
export type City = Overview['cities'][number];
export type Journey = Overview['journeys'][number];
/** `pickable: false` keeps one row plain text in a pickable list (a key the store would refuse). */
export interface BarRow { key: string; value: number; label?: string; sub?: string; pickable?: boolean }
