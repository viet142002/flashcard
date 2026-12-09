import type { ReactNode } from 'react';

export interface StateProps {
  loading: boolean;
  error?: string | null;
  empty?: boolean;
  emptyView: ReactNode;
  onRetry?(): void;
  children: ReactNode;
}

// The four states every data screen must have: loading, error, empty, normal.
export function State({ loading, error, empty, emptyView, onRetry, children }: StateProps) {
  if (loading) return <p role="status" className="muted">Đang tải…</p>;
  if (error) {
    return (
      <div role="alert" className="card">
        <p className="error">{error}</p>
        {onRetry && <button onClick={onRetry}>Thử lại</button>}
      </div>
    );
  }
  if (empty) return <>{emptyView}</>;
  return <>{children}</>;
}
