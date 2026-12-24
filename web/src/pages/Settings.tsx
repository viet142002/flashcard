import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Confirm } from '../components/Confirm';
import { Icon } from '../components/Icon';
import { ReminderSettings } from '../components/ReminderSettings';
import { clearLocal } from '../lib/account';
import type { Api } from '../lib/api';
import type { Db } from '../lib/db';
import { disableReminder } from '../lib/reminder';
import type { Session } from '../lib/session';
import { NEW_PER_DAY } from '../lib/study';
import { DEFAULT_RETENTION, RETENTIONS } from '../lib/schedule';
import { englishVoices, speak, speechPrefs, type SpeechPrefs } from '../lib/speech';
import type { Sync } from '../lib/sync';
import { useLive } from '../lib/useLive';

const DICTIONARY = 'https://github.com/skypediacode/english-vietnamese-dictionary';

export function Settings({ api, db, sync, session, onSignOut }: { api: Api; db: Db; sync: Sync; session: Session; onSignOut(): void }) {
  const [email] = useState(() => session.email());
  const [ai, setAi] = useState<{ remaining: number; limit?: number } | 'error' | null>(null);
  const [syncNote, setSyncNote] = useState('');
  const [voice, setVoice] = useState(() => speechPrefs.get());
  const changeVoice = (next: SpeechPrefs) => { speechPrefs.set(next); setVoice(speechPrefs.get()); };
  const [voices, setVoices] = useState(englishVoices);
  useEffect(() => {
    const load = () => setVoices(englishVoices()); // the list arrives after the page opens
    globalThis.speechSynthesis?.addEventListener?.('voiceschanged', load);
    load();
    return () => globalThis.speechSynthesis?.removeEventListener?.('voiceschanged', load);
  }, []);
  const storedNew = useLive(async () => ((await db.meta.get('newPerDay'))?.value as number | undefined) ?? NEW_PER_DAY, [db]).data;
  const retention = useLive(async () => ((await db.meta.get('retention'))?.value as number | undefined) ?? DEFAULT_RETENTION, [db]).data;
  const [newDraft, setNewDraft] = useState<string | null>(null); // null: show what is stored
  const [newNote, setNewNote] = useState('');
  async function saveNewPerDay(value: string) {
    const raw = value.trim();
    const n = Number(raw);
    if (!raw || !Number.isInteger(n) || n < 0 || n > 100) { setNewNote('Nhập số từ 0 đến 100.'); return; }
    setNewDraft(raw);
    setNewNote('Đang lưu…');
    const r = await api.saveSettings({ newPerDay: n });
    if (!r.ok) { setNewNote(r.error === 'offline' ? 'Mất mạng, chưa lưu được.' : 'Không lưu được, thử lại.'); return; }
    await db.meta.put({ key: 'newPerDay', value: n });
    setNewDraft(null);
    setNewNote('Đã lưu.');
  }
  // Typed numbers save on Enter or on leaving the box; an untouched box saves nothing.
  const commitTyped = () => { if (newDraft !== null && newDraft !== String(storedNew)) void saveNewPerDay(newDraft); };
  const step = (by: number) => void saveNewPerDay(String(Math.min(100, Math.max(0, Number(newDraft ?? storedNew) + by))));
  const [unsynced, setUnsynced] = useState<number | null>(null);
  const lastSync = useLive(async () => ({ at: (await db.meta.get('lastSyncAt'))?.value as number | undefined }), [db]).data?.at;

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setAi(null);
    void api.summary().then((r) => { if (alive) setAi(r.ok ? { remaining: r.data.aiRemaining, limit: r.data.aiLimit } : 'error'); });
    return () => { alive = false; };
  }, [api, attempt]);

  // Only an admin gets an answer; everyone else (or offline) just does not see the row.
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    let alive = true;
    void api.listMembers().then((r) => { if (alive) setIsAdmin(r.ok); });
    return () => { alive = false; };
  }, [api]);

  async function syncNow() {
    setSyncNote('Đang đồng bộ…');
    const r = await sync.syncNow();
    setSyncNote(r.ok ? 'Đồng bộ xong.' : r.error === 'offline' ? 'Mất mạng, sẽ đồng bộ sau.' : 'Lỗi đồng bộ, thử lại sau.');
  }
  const [deleting, setDeleting] = useState(false);
  const [typedEmail, setTypedEmail] = useState('');
  const [deleteError, setDeleteError] = useState('');
  async function deleteAccount() {
    setDeleting(false);
    setDeleteError('');
    if (sync.getStatus().running) await sync.syncNow();
    const r = await api.deleteAccount();
    if (!r.ok) { setDeleteError(r.error === 'offline' ? 'Mất mạng, chưa xoá được tài khoản.' : 'Chưa xoá được tài khoản, thử lại.'); return; }
    await signOut(); // the server copy is gone, so nothing unsynced is worth keeping
  }
  async function signOut() {
    setUnsynced(null);
    if (sync.getStatus().running) await sync.syncNow(); // let the run in flight finish, or it would write after the wipe
    await disableReminder(api, db); // needs the session, and this device stops being theirs
    session.clear(); // stops the periodic sync, so nothing can pull data back in after the wipe
    await clearLocal(db);
    onSignOut();
  }
  async function askSignOut() {
    const pending = await sync.pendingCount();
    if (pending > 0) setUnsynced(pending);
    else await signOut();
  }

  return (
    <div className="settings">
      <div className="screen-head"><h1>Cài đặt</h1></div>

      <div className="card rows">
        <div className="row-item">
          <span className="grow">{email}<span className="muted card-meta">Đồng bộ lần cuối: {lastSync ? new Date(lastSync).toLocaleString('vi-VN') : 'chưa lần nào'}</span></span>
          <button className="icon-button" aria-label="Đồng bộ ngay" onClick={() => void syncNow()}><Icon name="sync" /></button>
        </div>
        {syncNote && <p role="status">{syncNote}</p>}
      </div>

      <h2 className="group">Học tập</h2>
      <div className="card rows">
        <div className="row-item">
          <span className="grow">Thẻ mới mỗi ngày</span>
          <span className="stepper">
            <button aria-label="Bớt một thẻ mới" onClick={() => step(-1)}><Icon name="minus" /></button>
            <input type="number" min="0" max="100" aria-label="Số thẻ mới mỗi ngày" value={newDraft ?? storedNew ?? ''}
              onChange={(e) => { setNewDraft(e.target.value); setNewNote(''); }} onBlur={commitTyped} onKeyDown={(e) => { if (e.key === 'Enter') commitTyped(); }} />
            <button aria-label="Thêm một thẻ mới" onClick={() => step(1)}><Icon name="plus" /></button>
          </span>
        </div>
        {newNote && <p role="status">{newNote}</p>}
        <label className="row-item"><span className="grow">Mức nhớ mục tiêu<span className="muted card-meta">Cao hơn thì nhớ chắc hơn nhưng ôn nhiều hơn</span></span>
          <select aria-label="Mức nhớ mục tiêu" value={retention ?? DEFAULT_RETENTION} onChange={(e) => void db.meta.put({ key: 'retention', value: Number(e.target.value) })}>
            {RETENTIONS.map((r) => <option key={r} value={r}>{Math.round(r * 100)}%</option>)}
          </select>
        </label>
        <div className="row-item">
          <span className="grow">Lượt AI hôm nay</span>
          <span className="muted">{ai === null ? 'Đang tải…' : ai === 'error' ? 'Không tải được.' : ai.limit === undefined ? `Còn ${ai.remaining} lượt.` : `Đã dùng ${Math.max(0, ai.limit - ai.remaining)}, còn ${ai.remaining}.`}</span>
          {ai === 'error' && <button onClick={() => setAttempt((n) => n + 1)}>Thử lại</button>}
        </div>
      </div>

      <ReminderSettings api={api} db={db} />

      <h2 className="group">Giọng đọc</h2>
      <div className="card rows">
        <label className="row-item"><span className="grow">Giọng</span>
          <select value={voice.lang} onChange={(e) => changeVoice({ ...voice, lang: e.target.value as SpeechPrefs['lang'], voiceURI: '' })}>
            <option value="en-US">Giọng Mỹ</option>
            <option value="en-GB">Giọng Anh</option>
          </select>
        </label>
        <label className="row-item"><span className="grow">Giọng cụ thể trên máy này</span>
          <select value={voices.some((v) => v.voiceURI === voice.voiceURI) ? voice.voiceURI : ''} onChange={(e) => changeVoice({ ...voice, voiceURI: e.target.value })}>
            <option value="">Mặc định theo giọng ở trên</option>
            {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
          </select>
        </label>
        <label className="row-item"><span className="grow">Tốc độ đọc: {voice.rate}</span>
          <input type="range" min="0.5" max="1.5" step="0.1" value={voice.rate} onChange={(e) => changeVoice({ ...voice, rate: Number(e.target.value) })} />
        </label>
        <button className="row-item" onClick={() => speak('This is how it sounds.')}>Nghe thử</button>
      </div>

      {isAdmin && (
        <div className="card rows" style={{ marginTop: '1rem' }}>
          <Link className="row-item" to="/admin"><span className="grow">Quản trị</span><Icon name="right" /></Link>
        </div>
      )}

      <h2 className="group">Dữ liệu</h2>
      <div className="card rows">
        <Link className="row-item" to="/import"><span className="grow">Nhập và xuất</span><Icon name="right" /></Link>
        <Link className="row-item" to="/privacy"><span className="grow">Quyền riêng tư</span><Icon name="right" /></Link>
        <p className="muted">
          Nguồn từ điển: <a href={DICTIONARY} target="_blank" rel="noreferrer">english-vietnamese-dictionary (Skypedia)</a>, giấy phép CC BY-SA 4.0.
          Dựa trên MinhQND Dictionary, Wiktionary và các nguồn mở khác ghi trong ATTRIBUTION.md của kho này.
        </p>
      </div>

      <h2 className="group">Trợ giúp</h2>
      <div className="card rows">
        <Link className="row-item" to="/guide"><span className="grow">Hướng dẫn sử dụng</span><Icon name="right" /></Link>
        <a className="row-item" href="/about/"><span className="grow">Giới thiệu</span><Icon name="right" /></a>
      </div>

      <div className="card rows" style={{ marginTop: '1rem' }}>
        <button className="row-item" onClick={() => void askSignOut()}>Đăng xuất</button>
        <button className="row-item danger" onClick={() => { setTypedEmail(''); setDeleting(true); }}>Xoá tài khoản</button>
        <p className="muted">Xoá toàn bộ thẻ, bộ và lịch sử ôn trên máy chủ. Không lấy lại được; muốn giữ thẻ thì xuất file trước.</p>
        {deleteError && <p role="alert" className="error">{deleteError}</p>}
      </div>

      <Confirm open={unsynced !== null} danger title="Đăng xuất khi chưa đồng bộ?" confirmLabel="Vẫn đăng xuất"
        body={`Còn ${unsynced ?? 0} thay đổi chưa gửi lên máy chủ. Đăng xuất sẽ xoá chúng khỏi trình duyệt này.`}
        onConfirm={() => void signOut()} onCancel={() => setUnsynced(null)} />
      <Confirm open={deleting} danger title="Xoá tài khoản vĩnh viễn?" confirmLabel="Xoá vĩnh viễn" body="Thao tác này không hoàn tác được."
        confirmDisabled={!email || typedEmail.trim().toLowerCase() !== email.toLowerCase()}
        onConfirm={() => void deleteAccount()} onCancel={() => setDeleting(false)}>
        <label>Gõ email của bạn để xác nhận <input type="text" autoComplete="off" value={typedEmail} onChange={(e) => setTypedEmail(e.target.value)} /></label>
      </Confirm>
    </div>
  );
}
