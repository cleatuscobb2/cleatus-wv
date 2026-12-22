// A headline number that counts up to its value, once per change of value.
// Screen readers get the final value only; the moving one is hidden from them.
import { useEffect, useRef, useState } from 'react';
import { fmt } from '../format.ts';
import { useReducedMotion } from '../ui/hooks.ts';
import { countAt } from './motion.ts';

const MS = 700;

export function CountUp({ value, format = fmt }: { value: number; format?(n: number): string }) {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState(reduced ? value : 0);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  useEffect(() => {
    // Reduced motion, or a hidden tab (where animation frames don't run): land at once.
    if (reduced || document.hidden) { setShown(value); return; }
    const from = shownRef.current;
    if (from === value) return;
    let raf = 0;
    const start = performance.now();
    const step = (now: number) => {
      const elapsed = now - start;
      setShown(countAt(from, value, elapsed, MS));
      if (elapsed < MS) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, reduced]);

  return (
    <span className="an-count">
      <span className="an-sr">{format(value)}</span>
      <span aria-hidden="true">{format(reduced ? value : shown)}</span>
    </span>
  );
}
