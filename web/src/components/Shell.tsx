import { useSyncExternalStore } from 'react';
import { NavLink, Outlet } from 'react-router';
import { useServices } from '../services';

function syncLabel(running: boolean, last: ReturnType<ReturnType<typeof useServices>['sync']['getStatus']>['last']): string {
  if (running) return 'Đang đồng bộ…';
  if (!last) return 'Chưa đồng bộ';
  if (last.ok) return 'Đã đồng bộ';
  return last.error === 'offline' ? 'Mất mạng, sẽ đồng bộ sau' : 'Lỗi đồng bộ, sẽ thử lại';
}

export function Shell() {
  const { sync } = useServices();
  const status = useSyncExternalStore(sync.subscribe, sync.getStatus);
  return (
    <div className="shell">
      <nav aria-label="Điều hướng">
        <NavLink to="/" end>Hôm nay</NavLink>
        <NavLink to="/cards">Thẻ</NavLink>
        <NavLink to="/game">Gõ chữ</NavLink>
        <NavLink to="/settings">Cài đặt</NavLink>
        <div className="sync-box">
          <span className={`sync-status${!status.running && status.last && !status.last.ok ? ' problem' : ''}`} role="status">{syncLabel(status.running, status.last)}</span>
          <button className="sync-now" disabled={status.running} onClick={() => void sync.syncNow()}>Đồng bộ ngay</button>
        </div>
      </nav>
      <main><Outlet /></main>
    </div>
  );
}
