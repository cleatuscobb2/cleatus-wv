// A row's sparkline: 64×20, decorative (the row's numbers are the readable version).
const W = 64, H = 20, PAD = 2;

export function Spark({ values }: { values?: number[] }) {
  const v = (values ?? []).map((n) => (Number.isFinite(n) && n > 0 ? n : 0));
  if (v.length < 2) return <span className="an-spark an-spark--none" aria-hidden="true" />;
  const top = Math.max(...v);
  const step = (W - PAD * 2) / (v.length - 1);
  const y = (n: number) => (top > 0 ? H - PAD - (n / top) * (H - PAD * 2) : H - PAD);
  const points = v.map((n, i) => `${(PAD + i * step).toFixed(1)},${y(n).toFixed(1)}`).join(' ');
  return (
    <svg className="an-spark" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true" focusable="false">
      <polyline points={points} fill="none" stroke="var(--an-series)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
