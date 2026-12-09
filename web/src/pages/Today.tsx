import { useLiveQuery } from 'dexie-react-hooks';
import type { Db } from '../lib/db';
import { State } from '../components/State';

export function Today({ db, now }: { db: Db; now(): number }) {
  // Cards that exist and are not deleted; due ones are those whose review state says due_at <= now.
  const counts = useLiveQuery(async () => {
    const total = await db.cards.filter((c) => c.deleted_at === null).count();
    const states = await db.reviewStates.where('due_at').belowOrEqual(now()).toArray();
    const cards = await db.cards.bulkGet(states.map((s) => s.card_id));
    return { total, due: cards.filter((c) => c && c.deleted_at === null).length };
  }, [db]);

  return (
    <>
      <h1>Hôm nay</h1>
      <State loading={counts === undefined} empty={counts?.total === 0}
        emptyView={<div className="card"><p>Chưa có thẻ nào.</p><p className="muted">Cài extension rồi bôi đen một từ khi đọc web, hoặc thêm thẻ bằng tay ở mục Thẻ.</p></div>}>
        <div className="card" style={{ textAlign: 'center' }}>
          <p style={{ fontSize: '2rem', margin: '.25rem 0' }}>{counts?.due ?? 0} thẻ đến hạn</p>
          <button className="primary" disabled>Bắt đầu ôn</button>
          <p className="muted">Sắp có.</p>
        </div>
      </State>
    </>
  );
}
