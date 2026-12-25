/**
 * The bar an editor saves from. It is fixed to the bottom of the window, as it always was, so
 * the save is in reach wherever the writing is; a spacer as tall as the bar sits in the page
 * so the last lines are never under it.
 *
 *   <EditorFoot line="Unsaved changes" note={note}>
 *     <Check label="Draft — not on the site" ... />
 *     <Button variant="primary" disabled={...}>Review &amp; publish</Button>
 *   </EditorFoot>
 *
 * The note is a polite live region, as the entry and trip pages' was. The picture page's was a
 * status (read out whole each time): `noteRole="status"` keeps that.
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

export function EditorFoot({ line, note, noteRole, children }: {
  /** Where things stand: "No unsaved changes", or what is in the way of saving. */
  line: string;
  /** What the last save did. Announced politely when it changes. */
  note?: ReactNode;
  /** 'status' makes the note a `role="status"` element; left out, it is `aria-live="polite"`. */
  noteRole?: 'status';
  /** The draft tick and the save button. */
  children: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = bar.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => setHeight(Math.ceil(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return (
    <>
      <div className="ed-foot-room" style={height != null ? { height } : undefined} aria-hidden="true" />
      <div ref={bar} className="ed-foot">
        <span className="ed-foot__line">{line}</span>
        {children}
        {noteRole === 'status'
          ? <span className="ed-foot__note" role="status">{note}</span>
          : <span className="ed-foot__note" aria-live="polite">{note}</span>}
      </div>
    </>
  );
}
