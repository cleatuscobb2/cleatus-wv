// The headline count-up: 700ms with an ease-out cubic, rounded to whole numbers.

/** The number to show `elapsed` ms into a count from `from` to `to`. Reduced motion lands at once. */
export function countAt(from: number, to: number, elapsed: number, ms = 700, reduced = false): number {
  if (reduced || !(ms > 0) || elapsed >= ms) return Math.round(to);
  const t = Math.max(0, elapsed) / ms;
  const eased = 1 - (1 - t) ** 3;
  return Math.round(from + (to - from) * eased);
}
