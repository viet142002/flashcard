import { useId, type ReactNode } from 'react';
import { Modal } from './Modal';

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
  const titleId = useId();
  if (!open) return null;
  return (
    <Modal labelledBy={titleId} onClose={onCancel}>
        <h2 id={titleId} style={{ margin: 0 }}>{title}</h2>
        <p style={{ margin: 0 }}>{body}</p>
        {children}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button onClick={onCancel}>{cancelLabel}</button>
          <button className={danger ? 'danger' : 'primary'} disabled={confirmDisabled} onClick={onConfirm}>{confirmLabel}</button>
        </div>
    </Modal>
  );
}
