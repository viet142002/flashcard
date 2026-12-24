import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Icon } from '../components/Icon';
import { State } from '../components/State';
import { Stats } from '../components/Stats';
import { EXTENSION_URL } from '../config';
import type { Mode } from '../types';
import type { Db } from '../lib/db';
import { canSpeak } from '../lib/speech';
import { loadStats } from '../lib/stats';
import { todayPlan } from '../lib/study';
import { useLive } from '../lib/useLive';

const MODES: [Exclude<Mode, 'flip'>, string, 'keyboard' | 'choice' | 'ear'][] = [['type', 'Gõ từ', 'keyboard'], ['choice', 'Trắc nghiệm', 'choice'], ['listen', 'Nghe', 'ear']];

function Modes({ choiceReady, practice }: { choiceReady: boolean; practice: boolean }) {
  const locked: Partial<Record<Mode, string>> = {
    choice: choiceReady ? undefined : 'Cần ít nhất 4 thẻ có nghĩa khác nhau',
    listen: canSpeak() ? undefined : 'Trình duyệt này không đọc được giọng nói.',
  };
  return (
    <>
      {practice && <p className="muted group">Luyện tập (không đổi lịch)</p>}
      <div className="modes">
        {MODES.map(([mode, label, icon]) => (locked[mode]
          ? <button key={mode} disabled><Icon name={icon} />{label}</button>
          : <Link key={mode} className="button" to={`/review/${mode}`}><Icon name={icon} />{label}</Link>))}
      </div>
      {Object.values(locked).map((why) => why && <p key={why} className="muted modes-why">{why}</p>)}
    </>
  );
}

export function Today({ db, now }: { db: Db; now(): number }) {
  // Nothing in the database changes when a card becomes due or midnight passes, so look again every minute.
  const [tick, setTick] = useState(0);
  useEffect(() => { const id = setInterval(() => setTick((n) => n + 1), 60_000); return () => clearInterval(id); }, []);
  const { data, error, loading, retry } = useLive(() => todayPlan(db, now()), [db, tick]);
  const stats = useLive(() => loadStats(db, now()), [db, tick]).data;

  return (
    <div className="today">
      <div className="screen-head">
        <h1>Hôm nay</h1>
        {data && data.totalCards > 0 && <span className="streak">Chuỗi {data.streak} ngày</span>}
      </div>
      <State loading={loading} error={error} onRetry={retry} empty={data?.totalCards === 0}
        emptyView={
          <div className="card">
            <p>Chưa có thẻ nào.</p>
            <p className="muted">Cài extension rồi bôi đen một từ khi đọc web, hoặc <Link to="/cards">thêm thẻ bằng tay</Link>.</p>
            <p><Link to="/import">Thêm bộ từ thông dụng</Link></p>
            <p><a href={EXTENSION_URL}>Tải extension</a></p>
            <p><Link to="/guide">Xem hướng dẫn</Link></p>
          </div>
        }>
        {data && (
          <>
            <div className="card today-hero">
              {data.queue.length > 0 ? (
                <>
                  <p className="due-count">{data.queue.length} thẻ đến hạn</p>
                  <p className="muted">{data.reviews} ôn lại, {data.fresh} thẻ mới</p>
                  <Link className="button primary" to="/review">Bắt đầu ôn</Link>
                </>
              ) : (
                <>
                  <p className="due-count">Đã ôn xong hôm nay</p>
                  {data.nextDueAt && <p className="muted">Thẻ tiếp theo đến hạn: {new Date(data.nextDueAt).toLocaleString('vi-VN')}</p>}
                </>
              )}
            </div>
            <Modes choiceReady={data.choiceReady} practice={data.queue.length === 0} />
            {data.byDeck.length > 0 && (
              <>
                <h2 className="group">Theo bộ</h2>
                <ul className="card rows plain">
                  {data.byDeck.map((d) => (
                    <li key={d.deckId}>
                      <Link className="row-item" to={`/review?deck=${d.deckId}`}><span className="grow">{d.name}</span><span className="muted">{d.count} thẻ</span><Icon name="right" /></Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
            {stats && (
              <>
                <div className="tiles">
                  <div className="card"><p className="muted">Tỉ lệ nhớ</p><p><b>{stats.retention ? `${stats.retention.percent}%` : '–'}</b></p></div>
                  <div className="card"><p className="muted">Ngày mai</p><p><b>{stats.forecast[1]?.count ?? 0} thẻ</b></p></div>
                </div>
                <details className="more-stats">
                  <summary>Xem thống kê đầy đủ</summary>
                  <Stats data={stats} />
                </details>
              </>
            )}
          </>
        )}
      </State>
    </div>
  );
}
