// Small browser hooks shared by the panels.
import { useEffect, useMemo, useState } from 'react';
import type { RefObject } from 'react';

/**
 * A ref that works both ways: pass it as `ref={…}` (React calls it, as a
 * callback ref) and read `.current` like a RefObject.
 */
export type WidthRef<T> = RefObject<T> & ((el: T | null) => void);

/** Content-box width, the same box ResizeObserver's contentRect reports. */
function contentWidth(el: Element): number {
  const cs = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  const w = el.getBoundingClientRect().width
    - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth);
  return Math.max(0, w);
}

/**
 * The element's content-box width in px, kept current with a ResizeObserver;
 * 0 while nothing is attached. Works for elements that mount later (a panel
 * that first shows its empty note, or one that was hidden): the ref is a
 * callback, so attaching a new element starts measuring it.
 */
export function useWidth<T extends Element>(): [WidthRef<T>, number] {
  const [el, setEl] = useState<T | null>(null);
  const [width, setWidth] = useState(0);
  const ref = useMemo(() => {
    let current: T | null = null;
    const attach = (node: T | null) => { current = node; setEl(node); };
    Object.defineProperty(attach, 'current', { get: () => current, set: attach });
    return attach as WidthRef<T>;
  }, []);
  useEffect(() => {
    if (!el) { setWidth(0); return; }
    setWidth(contentWidth(el)); // right away, not a frame later
    const ro = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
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
