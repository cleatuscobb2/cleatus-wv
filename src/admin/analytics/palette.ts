// The only source of chart colours. Re-check any change with the dataviz validator (DESIGN.md §8).
export const VIZ = {
  ground: '#12161c', panel: '#171c23', rule: '#2a323c', axis: '#3b4450', text: '#edf1f3', muted: '#7b8592', link: '#7fd8e8',
  series: '#1fb0c9', context: '#69727f', beam: '#ffc24b',
  heat: ['#0c5764', '#077688', '#1696ad', '#3cb6ce', '#6fd5ec'],
  empty: '#1e252e',
  // hot: the click map's heat, drawn over the light page preview (as on the old page).
  hot: '#e2341c',
  good: '#0aac23', warn: '#fbb315', poor: '#dc3c3d', up: '#53c556', down: '#ff7b6e',
} as const;

export function vizVars(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(VIZ)) {
    if (typeof value === 'string') out['--an-' + name] = value;
    else value.forEach((c, i) => { out[`--an-${name}-${i + 1}`] = c; });
  }
  return out;
}

export function heatStep(v: number, top: number): 0 | 1 | 2 | 3 | 4 | 5 {
  if (!(v > 0) || !(top > 0)) return 0;
  const s = Math.ceil(5 * Math.sqrt(v / top));
  return Math.min(5, Math.max(1, s)) as 1 | 2 | 3 | 4 | 5;
}
