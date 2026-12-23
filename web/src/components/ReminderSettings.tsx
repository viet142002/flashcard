import { useEffect, useState } from 'react';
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
  // What the person just picked, shown at once while the permission prompt and the server catch up.
  const [pending, setPending] = useState<{ on: boolean; minute: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const locked = busy || pending !== null;
  const on = pending?.on ?? !!stored;
  const minute = pending?.minute ?? stored?.minute ?? chosen;

  // Kept until the stored value agrees, or the switch would flick back for a moment.
  useEffect(() => {
    if (!busy && pending && pending.on === !!stored && (!stored || stored.minute === pending.minute)) setPending(null);
  }, [busy, pending, stored]);

  async function apply(next: { on: boolean; minute: number }) {
    setPending(next);
    setBusy(true);
    setNote('');
    let problem = '';
    try {
      if (next.on) {
        const result = await enableReminder(api, db, next.minute);
        if (result !== 'ok') problem = PROBLEM[result];
      } else await disableReminder(api, db);
    } catch {
      problem = PROBLEM.error;
    }
    if (problem) { setPending(null); setChosen(stored?.minute ?? next.minute); setNote(problem); } // back to what is really stored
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
              <input type="checkbox" role="switch" className="switch" checked={on} disabled={locked} onChange={() => void apply({ on: !on, minute })} />
            </label>
            <label className="row-item"><span className="grow">Giờ nhắc</span>
              <select value={minute} disabled={locked} onChange={(e) => { const at = Number(e.target.value); setChosen(at); if (on) void apply({ on: true, minute: at }); }}>
                {MINUTES.map((m) => <option key={m} value={m}>{clock(m)}</option>)}
              </select>
            </label>
            {note && <p role="alert" className="error">{note}</p>}
          </>
        )}
      </div>
    </>
  );
}
