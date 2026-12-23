import { useState } from 'react';
import { Confirm } from './Confirm';
import type { Share } from '../lib/api';

export const shareLink = (id: string) => `${location.origin}/#/share/${id}`;

// Every live link, including those of decks deleted since, so none is left that cannot be taken back.
export function DeckShares({ shares, onRemove }: { shares: Share[]; onRemove(id: string): Promise<void> }) {
  const [removing, setRemoving] = useState<Share | null>(null);
  const [copied, setCopied] = useState('');
  if (!shares.length) return null;
  return (
    <section>
      <h2>Đang chia sẻ</h2>
      <p className="muted">Người được mời có link sẽ chép được từ, nghĩa, phiên âm và ví dụ. Bấm Chia sẻ lại để cập nhật nội dung.</p>
      <ul className="card plain">
        {shares.map((s) => (
          <li key={s.id} className="list-row share-row">
            <span className="grow">{s.name} <span className="muted">{s.count} thẻ</span></span>
            <input type="text" readOnly aria-label={`Link chia sẻ ${s.name}`} value={shareLink(s.id)} onFocus={(e) => e.target.select()} />
            <button onClick={() => void navigator.clipboard?.writeText(shareLink(s.id)).then(() => setCopied(s.id), () => {})}>{copied === s.id ? 'Đã chép' : 'Chép link'}</button>
            <button className="danger" aria-label={`Thu hồi link ${s.name}`} onClick={() => setRemoving(s)}>Thu hồi</button>
          </li>
        ))}
      </ul>
      <Confirm open={!!removing} danger title={`Thu hồi link “${removing?.name ?? ''}”?`} body="Link sẽ hết dùng được. Người đã chép vẫn giữ bản của họ." confirmLabel="Thu hồi"
        onConfirm={() => { void onRemove(removing!.id); setRemoving(null); }} onCancel={() => setRemoving(null)} />
    </section>
  );
}
