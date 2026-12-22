import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Sentence } from '../components/Sentence';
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
            <div className="card today-hero">
              {data.hero && <p className="en hero-sentence" data-testid="hero"><Sentence text={data.hero.sentence} word={data.hero.word} gap /></p>}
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
              <Modes choiceReady={data.choiceReady} practice={data.queue.length === 0} />
            </div>
            <div className="streak">
              <strong>Chuỗi ngày: {data.streak}</strong>
              <span className="week" role="img" aria-label={`Đã ôn ${data.week.filter(Boolean).length} trong 7 ngày qua`}>{data.week.map((on, i) => <i key={i} className={on ? 'on' : ''} />)}</span>
            </div>
            {data.byDeck.length > 0 && (
              <ul className="deck-chips">
                {data.byDeck.map((d) => <li key={d.deckId}><Link to="/cards" state={{ deckId: d.deckId }}>{d.name}: {d.count}</Link></li>)}
              </ul>
            )}
          </>
        )}
      </State>
    </>
  );
}
