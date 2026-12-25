// A modal over the page: the review before a save, a confirm, a small form. The browser's own <dialog>,
// so Escape, the focus trap and the backdrop come for free.
import { useEffect, useId, useRef } from 'react';
import type { ReactNode } from 'react';

export function Dialog({ open, onClose, title, actions, children }: {
  open: boolean;
  /** Escape, or anything else that closes it. The owner sets `open` false. */
  onClose(): void;
  title: ReactNode;
  /** The buttons at the foot, the main one last. */
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const head = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="ad-dialog"
      aria-labelledby={head}
      // Escape fires `cancel` first; the owner hears one onClose and decides. The dialog itself
      // only ever closes because `open` went false.
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClose={() => { if (open) onClose(); }}
    >
      <h2 id={head} className="ad-dialog__title">{title}</h2>
      {children}
      {actions ? <div className="ad-dialog__actions">{actions}</div> : null}
    </dialog>
  );
}
