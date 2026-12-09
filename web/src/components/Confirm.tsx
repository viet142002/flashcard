import { useEffect, useId, useRef, type ReactNode } from 'react';

export interface ConfirmProps {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  confirmDisabled?: boolean;
  cancelLabel?: string;
  children?: ReactNode;
  onConfirm(): void;
  onCancel(): void;
}

export function Confirm({ open, title, body, confirmLabel, danger, confirmDisabled, cancelLabel = 'Huỷ', children, onConfirm, onCancel }: ConfirmProps) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  useEffect(() => { if (open) box.current?.focus(); }, [open]);
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}>
      <div ref={box} className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        onKeyDown={(e) => { if (e.key === 'Escape') onCancel(); }}>
        <h2 id={titleId} style={{ margin: 0 }}>{title}</h2>
        <p style={{ margin: 0 }}>{body}</p>
        {children}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button onClick={onCancel}>{cancelLabel}</button>
          <button className={danger ? 'danger' : 'primary'} disabled={confirmDisabled} onClick={onConfirm}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
