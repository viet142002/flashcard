import { useSyncExternalStore } from 'react';
import { Link, Outlet, useLocation } from 'react-router';
import { useServices } from '../services';

function syncLabel(running: boolean, last: ReturnType<ReturnType<typeof useServices>['sync']['getStatus']>['last']): string {
  if (running) return 'Đang đồng bộ…';
  if (!last) return 'Chưa đồng bộ';
  if (last.ok) return 'Đã đồng bộ';
  return last.error === 'offline' ? 'Mất mạng, sẽ đồng bộ sau' : 'Lỗi đồng bộ, sẽ thử lại';
}

// Screens without a tab of their own light the tab they are reached from.
const UNDER: Record<string, string> = { review: '/', decks: '/cards', import: '/cards', share: '/cards', admin: '/settings' };

// Line icons on a 24px grid; only the bottom bar on narrow screens shows them.
const TABS: [string, string, string][] = [
  ['/', 'Hôm nay', 'M4 10.5 12 4l8 6.5V18a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z M9 16h6'],
  ['/cards', 'Thẻ', 'M5 8h11a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2Z M7 4h11a3 3 0 0 1 3 3v8'],
  ['/read', 'Đọc', 'M12 6.5C10.5 5 8 4.5 4 5v13c4-.5 6.5 0 8 1.5 1.5-1.5 4-2 8-1.5V5c-4-.5-6.5 0-8 1.5Z M12 6.5v13'],
  ['/game', 'Gõ chữ', 'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2Z M6 10h.01 M10 10h.01 M14 10h.01 M18 10h.01 M8 14h8'],
  ['/settings', 'Cài đặt', 'M4 7h9 M17 7h3 M4 17h3 M11 17h9 M15 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z M9 15a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z'],
];

export function Shell() {
  const { sync } = useServices();
  const status = useSyncExternalStore(sync.subscribe, sync.getStatus);
  const { pathname } = useLocation();
  const first = pathname.split('/')[1] ?? '';
  const current = UNDER[first] ?? `/${first}`;
  return (
    <div className="shell">
      <nav aria-label="Điều hướng">
        {TABS.map(([to, label, icon]) => (
          <Link key={to} to={to} aria-current={to === current ? 'page' : undefined}>
            <svg className="tab-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
            <span className="tab-label">{label}</span>
          </Link>
        ))}
        <div className="sync-box">
          <span className={`sync-status${!status.running && status.last && !status.last.ok ? ' problem' : ''}`} role="status">{syncLabel(status.running, status.last)}</span>
          <button className="sync-now" disabled={status.running} onClick={() => void sync.syncNow()}>Đồng bộ ngay</button>
        </div>
      </nav>
      <main key={pathname}><Outlet /></main>{/* keyed so each screen plays its entrance */}
    </div>
  );
}
