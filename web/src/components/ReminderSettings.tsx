import { useState } from 'react';
import type { Api } from '../lib/api';
import type { Db } from '../lib/db';
import { DEFAULT_MINUTE, disableReminder, enableReminder, reminderSupported, storedReminder } from '../lib/reminder';
import { useLive } from '../lib/useLive';

const clock = (minute: number) => `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
const MINUTES = Array.from({ length: 96 }, (_, i) => i * 15);
const PROBLEM = {
  denied: 'Trình duyệt đang chặn thông báo. Mở quyền thông báo cho trang này rồi bật lại.',
  offline: 'Mất mạng, chưa lưu được.',
  error: 'Chưa bật được nhắc ôn, thử lại sau.',
};

export function ReminderSettings({ api, db }: { api: Api; db: Db }) {
  const stored = useLive(async () => ({ value: await storedReminder(db) }), [db]).data?.value;
  const [chosen, setChosen] = useState(DEFAULT_MINUTE); // the time picked while the switch is still off
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const minute = stored?.minute ?? chosen;

  async function turnOn(at: number) {
    setBusy(true);
    setNote('');
    const result = await enableReminder(api, db, at);
    setNote(result === 'ok' ? 'Đã lưu.' : PROBLEM[result]);
    setBusy(false);
  }
  async function turnOff() {
    setBusy(true);
    setNote('');
    await disableReminder(api, db);
    setBusy(false);
  }

  return (
    <>
      <h2 className="group">Nhắc ôn</h2>
      <div className="card rows">
        {!reminderSupported() ? (
          <p className="muted">Trình duyệt này chưa nhận được thông báo đẩy. Trên iPhone: thêm web vào màn hình chính rồi mở từ đó.</p>
        ) : (
          <>
            <label className="row-item"><span className="grow">Nhắc hằng ngày</span>
              <input type="checkbox" role="switch" className="switch" checked={!!stored} disabled={busy} onChange={() => void (stored ? turnOff() : turnOn(minute))} />
            </label>
            <label className="row-item"><span className="grow">Giờ nhắc</span>
              <select value={minute} disabled={busy} onChange={(e) => { const at = Number(e.target.value); setChosen(at); if (stored) void turnOn(at); }}>
                {MINUTES.map((m) => <option key={m} value={m}>{clock(m)}</option>)}
              </select>
            </label>
            {note && <p role="status">{note}</p>}
          </>
        )}
      </div>
    </>
  );
}
