// Small browser hooks shared by the panels.
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

/** The element's content width in px, kept current with a ResizeObserver. 0 until measured. */
export function useWidth<T extends Element>(): [RefObject<T>, number] {
  const ref = useRef<T>(null) as RefObject<T>;
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

const REDUCE = '(prefers-reduced-motion: reduce)';

/** True when the reader has asked for less motion; follows changes live. */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => typeof matchMedia === 'function' && matchMedia(REDUCE).matches);
  useEffect(() => {
    const mq = matchMedia(REDUCE);
    const on = () => setReduced(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}
