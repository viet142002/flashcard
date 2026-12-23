import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Confirm } from '../components/Confirm';
import type { Api, Member } from '../lib/api';

type Load = Member[] | 'loading' | 'forbidden' | 'error';

export function Admin({ api }: { api: Api }) {
  const [members, setMembers] = useState<Load>('loading');
  const [attempt, setAttempt] = useState(0);
  const [ai, setAi] = useState({ used: 0, capacity: 0 });
  const [email, setEmail] = useState('');
  const [note, setNote] = useState('');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [blocking, setBlocking] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void api.listMembers().then((r) => {
      if (!alive) return;
      if (r.ok) setAi(r.data.ai);
      setMembers(r.ok ? r.data.members : r.error === 'auth' ? 'forbidden' : 'error');
    });
    return () => { alive = false; };
  }, [api, attempt]);

  async function save(change: { email: string; aiLimit?: number; blocked?: boolean }): Promise<boolean> {
    setNote('');
    const r = await api.saveMember(change);
    if (!r.ok) { setNote(r.error === 'offline' ? 'Mất mạng, chưa lưu được.' : 'Không lưu được, kiểm tra email rồi thử lại.'); return false; }
    setAttempt((n) => n + 1); // the list is reloaded so it shows what the server kept
    return true;
  }
  async function invite(e: { preventDefault(): void }) {
    e.preventDefault();
    if (email.trim() && await save({ email: email.trim(), blocked: false })) setEmail('');
  }
  function commitLimit(m: Member) {
    const raw = drafts[m.email];
    if (raw === undefined) return;
    const n = Number(raw);
    if (!raw.trim() || !Number.isInteger(n) || n < 0 || n > 500) { setNote('Lượt AI là số từ 0 đến 500.'); return; }
    setDrafts(({ [m.email]: _, ...rest }) => rest);
    if (n !== m.aiLimit) void save({ email: m.email, aiLimit: n });
  }

  return (
    <div className="settings">
      <div className="screen-head"><Link className="icon-button" to="/settings" aria-label="Về Cài đặt">←</Link><h1>Quản trị</h1></div>
      {members === 'loading' ? <p role="status" className="muted">Đang tải…</p>
        : members === 'forbidden' ? <p className="card">Bạn không có quyền quản trị.</p>
          : members === 'error' ? (
            <div role="alert" className="card">
              <p className="error">Không tải được danh sách.</p>
              <button onClick={() => { setMembers('loading'); setAttempt((n) => n + 1); }}>Thử lại</button>
            </div>
          ) : (
            <>
              <form className="card row" onSubmit={(e) => void invite(e)}>
                <input type="text" inputMode="email" autoComplete="off" aria-label="Email được mời" placeholder="ban@gmail.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                <button className="primary">Mời</button>
              </form>
              {note && <p role="alert" className="error">{note}</p>}
              <h2 className="group">AI hôm nay</h2>
              <p className="card" data-testid="ai-total">Đã dùng {ai.used.toLocaleString('vi-VN')} lượt, còn khoảng {Math.max(0, ai.capacity - ai.used).toLocaleString('vi-VN')} lượt cho cả nhóm.</p>
              <h2 className="group">Thành viên</h2>
              {members.length === 0 ? <p className="card">Chưa có ai trong danh sách.</p> : (
                <ul className="card rows plain">
                  {members.map((m) => (
                    <li key={m.email} className="row-item">
                      <span className="grow">{m.email}
                        <span className="muted card-meta">{[m.admin && 'Admin', m.blocked ? 'Đã khoá' : !m.registered && 'Chưa đăng nhập'].filter(Boolean).join(', ')}</span>
                        <span className="muted card-meta">Hôm nay dùng {m.used}, còn {Math.max(0, m.aiLimit - m.used)}</span>
                      </span>
                      <span className="stepper">
                        <input type="number" min="0" max="500" aria-label={`Lượt AI mỗi ngày của ${m.email}`} value={drafts[m.email] ?? m.aiLimit}
                          onChange={(e) => { setDrafts((d) => ({ ...d, [m.email]: e.target.value })); setNote(''); }}
                          onBlur={() => commitLimit(m)} onKeyDown={(e) => { if (e.key === 'Enter') commitLimit(m); }} />
                      </span>
                      <span className="member-action">
                        {m.admin ? null : m.blocked
                          ? <button aria-label={`Mở khoá ${m.email}`} onClick={() => void save({ email: m.email, blocked: false })}>Mở khoá</button>
                          : <button className="danger" aria-label={`Khoá ${m.email}`} onClick={() => setBlocking(m.email)}>Khoá</button>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="muted">Ô số ở mỗi dòng là hạn mức lượt AI mỗi ngày. Tổng còn lại là ước tính từ quỹ miễn phí dùng chung, làm mới lúc 7 giờ sáng. Câu đã tra trước đó không tính lượt.</p>
            </>
          )}
      <Confirm open={blocking !== null} danger title="Khoá người này?" confirmLabel="Khoá"
        body={`${blocking ?? ''} sẽ bị đăng xuất và không đăng nhập lại được. Thẻ của họ vẫn được giữ.`}
        onConfirm={() => { const who = blocking!; setBlocking(null); void save({ email: who, blocked: true }); }} onCancel={() => setBlocking(null)} />
    </div>
  );
}
