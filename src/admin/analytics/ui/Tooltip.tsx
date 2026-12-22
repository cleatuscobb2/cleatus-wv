// One tooltip for the whole page: fixed, 10px above the point, below it near the top, kept on screen.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

type Tip = { at: { x: number; y: number }; content: ReactNode } | null;
type Api = { show(at: { x: number; y: number }, content: ReactNode): void; hide(): void };

const Ctx = createContext<Api>({ show() {}, hide() {} });
const GAP = 10;
const EDGE = 8;

export function TooltipProvider({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<Tip>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const show = useCallback((at: { x: number; y: number }, content: ReactNode) => setTip({ at, content }), []);
  const hide = useCallback(() => { setTip(null); setPos(null); }, []);
  const api = useMemo(() => ({ show, hide }), [show, hide]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!tip || !el) return;
    const { width, height } = el.getBoundingClientRect();
    const left = Math.min(Math.max(tip.at.x - width / 2, EDGE), Math.max(EDGE, innerWidth - width - EDGE));
    let top = tip.at.y - height - GAP;
    if (top < EDGE) top = tip.at.y + GAP;
    top = Math.min(top, Math.max(EDGE, innerHeight - height - EDGE));
    setPos({ left, top });
  }, [tip]);

  // A fixed tooltip would drift from its point when the page scrolls or the window changes size.
  useEffect(() => {
    if (!tip) return;
    addEventListener('scroll', hide, { passive: true, capture: true });
    addEventListener('resize', hide);
    return () => { removeEventListener('scroll', hide, { capture: true }); removeEventListener('resize', hide); };
  }, [tip, hide]);

  return (
    <Ctx.Provider value={api}>
      {children}
      {tip ? (
        <div ref={box} className="an-tip" role="status"
          style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}>
          {tip.content}
        </div>
      ) : null}
    </Ctx.Provider>
  );
}

export function useTooltip(): Api {
  return useContext(Ctx);
}
