// No imports: used by the server (read API) and the development fixture.
export type SeriesKind = 'country' | 'source' | 'page';
export interface SeriesPoint { day: string; views: number }
export interface Series { kind: SeriesKind; key: string; days: SeriesPoint[]; views: number; prevViews: number }

// Sums neighbouring values into at most maxPoints buckets; the total never changes.
export function bucketSeries(values: number[], maxPoints: number): number[] {
  const n = values.length;
  const m = Math.min(maxPoints, n);
  const out: number[] = [];
  for (let i = 0; i < m; i++) {
    let sum = 0;
    for (let j = Math.floor((i * n) / m); j < Math.floor(((i + 1) * n) / m); j++) sum += values[j];
    out.push(sum);
  }
  return out;
}
