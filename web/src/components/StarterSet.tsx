import { useState } from 'react';
import { addBundle, loadStarterFile, parseStarter, STARTER_NAME } from '../lib/bundle';
import type { Store } from '../lib/store';

export function StarterSet({ store, load = loadStarterFile }: { store: Store; load?(): Promise<string> }) {
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true);
    setNote('Đang thêm…');
    try {
      const r = await addBundle(store, parseStarter(await load()), STARTER_NAME);
      setNote(`Đã thêm ${r.created} từ, bỏ qua ${r.skipped} từ đã có.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Không thêm được.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card stack">
      <h2>Bộ từ thông dụng</h2>
      <p className="muted">Khoảng 750 từ tiếng Anh hay gặp, có nghĩa và câu ví dụ, vào bộ “{STARTER_NAME}”. Từ bạn tự lưu vẫn được học trước.</p>
      <button disabled={busy} onClick={() => void add()}>Thêm bộ từ thông dụng</button>
      {note && <p role="status">{note}</p>}
    </section>
  );
}
