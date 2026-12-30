/** The filters, each on one of the trip's own pictures (./looks.ts draws them), to choose one for the whole reel. */
import { memo, useEffect, useRef } from 'react';
import { LOOKS, type Look } from '../../reel.ts';

export const Filters = memo(function Filters({ src, value, onPick }: { src: string; value: Look; onPick(look: Look): void }) {
  const canvases = useRef(new Map<Look, HTMLCanvasElement>());
  // One after another: a phone has the reel to draw at the same time. A sample that can't be drawn leaves its name, which works as well.
  useEffect(() => {
    let over = false;
    void (async () => {
      try {
        const { drawLook } = await import('./looks.ts');
        for (const { value: look } of LOOKS) {
          const canvas = canvases.current.get(look);
          if (over || !canvas) return;
          await drawLook(canvas, src, look);
        }
      } catch (e) { console.error(e); }
    })();
    return () => { over = true; };
  }, [src]);

  return (
    <div className="ad-field">
      <span className="ad-label" id="re-filter-l">Filter</span>
      <div className="re-filters" role="group" aria-labelledby="re-filter-l">
        {LOOKS.map((l) => (
          <button key={l.value} type="button" className="re-filter" aria-pressed={l.value === value} onClick={() => onPick(l.value)}>
            <canvas width={160} height={160} aria-hidden="true" ref={(c) => { if (c) canvases.current.set(l.value, c); else canvases.current.delete(l.value); }} />
            <span>{l.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
});
