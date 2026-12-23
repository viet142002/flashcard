import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { State } from '../components/State';
import type { Api, SharedDeck } from '../lib/api';
import { addBundle } from '../lib/bundle';
import type { Store } from '../lib/store';

const PREVIEW = 10;

export function SharePage({ store, api }: { store: Store; api: Api }) {
  const { id = '' } = useParams();
  const [deck, setDeck] = useState<SharedDeck | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setDeck(null); setError(''); setDone('');
    void api.getShare(id).then((r) => {
      if (!alive) return;
      if (r.ok) setDeck(r.data);
      else setError(r.error === 'offline' ? 'Không mở được link: đang mất mạng.' : 'Không mở được link. Có thể người chia sẻ đã thu hồi.');
    });
    return () => { alive = false; };
  }, [api, id, attempt]);

  async function add() {
    setBusy(true);
    try {
      const rows = deck!.cards.map((c, i) => ({ line: i + 1, ...c, source_sentence: '', sentence_vi: '', source_url: '', tags: '' }));
      const r = await addBundle(store, rows, deck!.name);
      setDone(`Đã thêm ${r.created} từ, bỏ qua ${r.skipped} từ đã có.`);
    } catch (e) {
      setDone(e instanceof Error ? e.message : 'Không thêm được.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <State loading={!deck && !error} error={error} onRetry={() => setAttempt((n) => n + 1)} empty={deck?.cards.length === 0}
      emptyView={<div className="card"><h1>{deck?.name}</h1><p>Bộ này chưa có từ nào.</p></div>}>
      {deck && (
        <div className="card stack">
          <h1>{deck.name}</h1>
          <p className="muted">{deck.cards.length} từ được chia sẻ với bạn.</p>
          <ul className="plain">
            {deck.cards.slice(0, PREVIEW).map((c, i) => <li key={i}><strong className="en">{c.word}</strong> {c.meanings.join('; ')}</li>)}
          </ul>
          {deck.cards.length > PREVIEW && <p className="muted">và {deck.cards.length - PREVIEW} từ nữa.</p>}
          {done ? <p role="status">{done} <Link to="/cards">Xem thẻ</Link></p>
            : <button className="primary" disabled={busy} onClick={() => void add()}>Thêm vào kho của tôi</button>}
        </div>
      )}
    </State>
  );
}
