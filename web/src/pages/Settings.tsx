import { useEffect, useState } from 'react';
import { Confirm } from '../components/Confirm';
import { clearLocal } from '../lib/account';
import type { Api } from '../lib/api';
import type { Db } from '../lib/db';
import type { Session } from '../lib/session';
import { NEW_PER_DAY } from '../lib/study';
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
  const [newDraft, setNewDraft] = useState<string | null>(null); // null: show what is stored
  const [newNote, setNewNote] = useState('');
  async function saveNewPerDay() {
    const raw = (newDraft ?? String(storedNew ?? '')).trim();
    const n = Number(raw);
    if (!raw || !Number.isInteger(n) || n < 0 || n > 100) { setNewNote('Nhập số từ 0 đến 100.'); return; }
    setNewNote('Đang lưu…');
    const r = await api.saveSettings({ newPerDay: n });
    if (!r.ok) { setNewNote(r.error === 'offline' ? 'Mất mạng, chưa lưu được.' : 'Không lưu được, thử lại.'); return; }
    await db.meta.put({ key: 'newPerDay', value: n });
    setNewDraft(null);
    setNewNote('Đã lưu.');
  }
  const [unsynced, setUnsynced] = useState<number | null>(null);
  const lastSync = useLive(async () => ({ at: (await db.meta.get('lastSyncAt'))?.value as number | undefined }), [db]).data?.at;

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setAi(null);
    void api.summary().then((r) => { if (alive) setAi(r.ok ? { remaining: r.data.aiRemaining, limit: r.data.aiLimit } : 'error'); });
    return () => { alive = false; };
  }, [api, attempt]);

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
    <>
      <h1>Cài đặt</h1>
      <div className="card settings">
      <section>
        <h2>Tài khoản</h2>
        <p>{email}</p>
        <button onClick={() => void askSignOut()}>Đăng xuất</button>
      </section>
      <section>
        <h2>Thẻ mới mỗi ngày</h2>
        <label>Số thẻ mới mỗi ngày
          <input type="number" min="0" max="100" value={newDraft ?? storedNew ?? ''} onChange={(e) => { setNewDraft(e.target.value); setNewNote(''); }} />
        </label>
        <button onClick={() => void saveNewPerDay()}>Lưu số thẻ mới</button>
        {newNote && <p role="status">{newNote}</p>}
      </section>
      <section>
        <h2>Giọng đọc</h2>
        <label>Giọng
          <select value={voice.lang} onChange={(e) => changeVoice({ ...voice, lang: e.target.value as SpeechPrefs['lang'], voiceURI: '' })}>
            <option value="en-US">Giọng Mỹ</option>
            <option value="en-GB">Giọng Anh</option>
          </select>
        </label>
        <label>Giọng cụ thể trên máy này
          <select value={voices.some((v) => v.voiceURI === voice.voiceURI) ? voice.voiceURI : ''} onChange={(e) => changeVoice({ ...voice, voiceURI: e.target.value })}>
            <option value="">Mặc định theo giọng ở trên</option>
            {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{v.name} ({v.lang})</option>)}
          </select>
        </label>
        <label>Tốc độ đọc: {voice.rate}
          <input type="range" min="0.5" max="1.5" step="0.1" value={voice.rate} onChange={(e) => changeVoice({ ...voice, rate: Number(e.target.value) })} />
        </label>
        <button onClick={() => speak('This is how it sounds.')}>Nghe thử</button>
      </section>
      <section>
        <h2>Lượt AI hôm nay</h2>
        <p>{ai === null ? 'Đang tải…' : ai === 'error' ? 'Không tải được.' : ai.limit === undefined ? `Còn ${ai.remaining} lượt.` : `Đã dùng ${Math.max(0, ai.limit - ai.remaining)}, còn ${ai.remaining}.`}</p>
        {ai === 'error' && <button onClick={() => setAttempt((n) => n + 1)}>Thử lại</button>}
      </section>
      <section>
        <h2>Đồng bộ</h2>
        <p>Đồng bộ lần cuối: {lastSync ? new Date(lastSync).toLocaleString('vi-VN') : 'chưa lần nào'}</p>
        <button onClick={() => void syncNow()}>Đồng bộ ngay</button>
        {syncNote && <p role="status">{syncNote}</p>}
      </section>
      <section>
        <h2>Nguồn từ điển</h2>
        <p>
          <a href={DICTIONARY} target="_blank" rel="noreferrer">english-vietnamese-dictionary (Skypedia)</a>, giấy phép CC BY-SA 4.0.
          Dựa trên MinhQND Dictionary, Wiktionary và các nguồn mở khác ghi trong ATTRIBUTION.md của kho này.
        </p>
      </section>
      <section>
        <h2>Xoá tài khoản</h2>
        <p className="muted">Xoá toàn bộ thẻ, bộ và lịch sử ôn trên máy chủ. Không lấy lại được; muốn giữ thẻ thì xuất file trước.</p>
        <button className="danger" onClick={() => { setTypedEmail(''); setDeleting(true); }}>Xoá tài khoản</button>
        {deleteError && <p role="alert" className="error">{deleteError}</p>}
      </section>
      </div>

      <Confirm open={unsynced !== null} danger title="Đăng xuất khi chưa đồng bộ?" confirmLabel="Vẫn đăng xuất"
        body={`Còn ${unsynced ?? 0} thay đổi chưa gửi lên máy chủ. Đăng xuất sẽ xoá chúng khỏi trình duyệt này.`}
        onConfirm={() => void signOut()} onCancel={() => setUnsynced(null)} />
      <Confirm open={deleting} danger title="Xoá tài khoản vĩnh viễn?" confirmLabel="Xoá vĩnh viễn" body="Thao tác này không hoàn tác được."
        confirmDisabled={!email || typedEmail.trim().toLowerCase() !== email.toLowerCase()}
        onConfirm={() => void deleteAccount()} onCancel={() => setDeleting(false)}>
        <label>Gõ email của bạn để xác nhận <input type="text" autoComplete="off" value={typedEmail} onChange={(e) => setTypedEmail(e.target.value)} /></label>
      </Confirm>
    </>
  );
}
