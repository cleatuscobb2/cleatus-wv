// Stub until part 1c. The real generator replaces this file; nothing else imports it.
import type { Days, Sel } from '../selection.ts';
import type { AnalyticsData, PageDetail, Series, VercelResult } from '../types.ts';
import type { Source } from '../data.ts';

export const FIXTURE_MARKER = 'cleatus-analytics-fixture';
type Opts = { end?: string; variant?: 'full' | 'empty' };

const todo = (): never => { throw new Error('The development fixture is not written yet (part 1c).'); };
export function makeOverview(_days: Days, _opts?: Opts): AnalyticsData { return todo(); }
export function makePage(_path: string, _days: Days, _opts?: Opts): PageDetail { return todo(); }
export function makeSeries(_sel: Sel, _days: Days, _opts?: Opts): Series { return todo(); }
export function makeVercel(_days: Days, _opts?: Opts): VercelResult { return todo(); }
export function fixtureSource(_variant: 'full' | 'empty' | 'error'): Source {
  return {
    overview: async () => todo(), page: async () => todo(),
    series: async () => todo(), vercel: async () => todo(),
  };
}
