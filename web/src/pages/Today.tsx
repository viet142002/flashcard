import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { State } from '../components/State';
import type { Mode } from '../types';
import type { Db } from '../lib/db';
import { canSpeak } from '../lib/speech';
import { todayPlan } from '../lib/study';
import { useLive } from '../lib/useLive';

const MODES: [Exclude<Mode, 'flip'>, string][] = [['type', 'Gõ từ'], ['choice', 'Trắc nghiệm'], ['listen', 'Nghe']];

function Modes({ choiceReady, practice }: { choiceReady: boolean; practice: boolean }) {
  const locked: Partial<Record<Mode, string>> = {
    choice: choiceReady ? undefined : 'Cần ít nhất 4 thẻ có nghĩa khác nhau',
    listen: canSpeak() ? undefined : 'Trình duyệt này không đọc được giọng nói.',
  };
  return (
    <>
      {practice && <p className="muted">Luyện tập (không đổi lịch)</p>}
      <div className="modes">
        {MODES.map(([mode, label]) => (locked[mode]
          ? <button key={mode} disabled>{label}</button>
          : <Link key={mode} className="button" to={`/review/${mode}`}>{label}</Link>))}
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

  return (
    <>
      <h1>Hôm nay</h1>
      <State loading={loading} error={error} onRetry={retry} empty={data?.totalCards === 0}
        emptyView={
          <div className="card">
            <p>Chưa có thẻ nào.</p>
            <p className="muted">Cài extension rồi bôi đen một từ khi đọc web, hoặc <Link to="/cards">thêm thẻ bằng tay</Link>.</p>
          </div>
        }>
        {data && (
          <>
            <div className="card" style={{ textAlign: 'center' }}>
              {data.queue.length > 0 ? (
                <>
                  <p style={{ fontSize: '2rem', margin: '.25rem 0' }}>{data.queue.length} thẻ đến hạn</p>
                  <p className="muted">{data.reviews} ôn lại · {data.fresh} thẻ mới</p>
                  <Link className="button primary" to="/review">Bắt đầu ôn</Link>
                </>
              ) : (
                <>
                  <p style={{ fontSize: '1.5rem', margin: '.25rem 0' }}>Đã ôn xong hôm nay</p>
                  {data.nextDueAt && <p className="muted">Thẻ tiếp theo đến hạn: {new Date(data.nextDueAt).toLocaleString('vi-VN')}</p>}
                </>
              )}
              <Modes choiceReady={data.choiceReady} practice={data.queue.length === 0} />
            </div>
            <p><strong>Chuỗi ngày: {data.streak}</strong></p>
            {data.byDeck.length > 0 && (
              <ul className="card" style={{ listStyle: 'none', margin: 0 }}>
                {data.byDeck.map((d) => <li key={d.deckId}>{d.name}: {d.count}</li>)}
              </ul>
            )}
          </>
        )}
      </State>
    </>
  );
}
