import { useLayoutEffect, useRef, type ReactNode } from 'react';

// The browser's modal dialog keeps Tab inside and hides the rest from screen readers.
export function Modal({ label, labelledBy, className, onClose, children }: { label?: string; labelledBy?: string; className?: string; onClose(): void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Layout effect: the cleanup has to close while the dialog is still in the page.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement as HTMLElement | null;
    dialog.showModal();
    // React's autoFocus runs before the dialog is open, so the field is marked instead. Else no button: Enter must not confirm by itself.
    (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog).focus();
    return () => { dialog.close(); opener?.focus(); };
  }, []);
  return (
    <dialog ref={ref} className={className ? `modal ${className}` : 'modal'} aria-label={label} aria-labelledby={labelledBy} tabIndex={-1}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); onClose(); } }}>
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
