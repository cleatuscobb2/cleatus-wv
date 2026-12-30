// A modal over the page: the review before a save, a confirm, a small form. The browser's own <dialog>,
// so Escape, the focus trap and the backdrop come for free.
import { useEffect, useId, useRef, useState } from 'react';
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
  /** How often the browser has closed it by itself. */
  const [shut, setShut] = useState(0);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open, shut]);
  return (
    <dialog
      ref={ref}
      className="ad-dialog"
      aria-labelledby={head}
      // Escape fires `cancel` first; the owner hears one onClose and decides. A second Escape, or a
      // phone's back button, closes it whatever is said here: when the owner still has it open (work
      // under way), it comes back, or what became of that work would never be seen.
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClose={() => { if (open) { setShut((n) => n + 1); onClose(); } }}
    >
      <h2 id={head} className="ad-dialog__title">{title}</h2>
      {children}
      {actions ? <div className="ad-dialog__actions">{actions}</div> : null}
    </dialog>
  );
}
