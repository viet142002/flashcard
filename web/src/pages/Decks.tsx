import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { Confirm } from '../components/Confirm';
import { Modal } from '../components/Modal';
import { State } from '../components/State';
import type { Api, Share } from '../lib/api';
import type { Db } from '../lib/db';
import type { DeckWithCount, Store } from '../lib/store';
import { todayPlan } from '../lib/study';
import type { Sync } from '../lib/sync';
import { useLive } from '../lib/useLive';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Có lỗi xảy ra.');
const shareLink = (id: string) => `${location.origin}/#/share/${id}`;

type Item = { deck: DeckWithCount } | { tag: string; count: number };

const More = ({ of, onClick }: { of: string; onClick(): void }) => (
  <button className="more" aria-label={`Thao tác với ${of}`} onClick={onClick}>
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" /></svg>
  </button>
);

export function Decks({ store, db, api, sync }: { store: Store; db?: Db; api?: Api; sync?: Sync }) {
  const { data, error, loading, retry } = useLive(async () => ({
    decks: await store.listDecks(),
    tags: await store.listTags(),
    due: new Map(db ? (await todayPlan(db, Date.now())).byDeck.map((d) => [d.deckId, d.count]) : []),
  }), [store, db]);
  const [params] = useSearchParams();
  const tab = params.get('tab') === 'tags' ? 'tags' : 'decks';

  // One dialog at a time: the sheet closes before a follow-up dialog opens.
  const [sheet, setSheet] = useState<Item | null>(null);
  const [creating, setCreating] = useState<string | null>(null); // the name being typed
  const [renaming, setRenaming] = useState<{ item: Item; value: string } | null>(null);
  const [deleting, setDeleting] = useState<DeckWithCount | null>(null);
  const [mode, setMode] = useState<'' | 'move' | 'delete'>('');
  const [dest, setDest] = useState('');
  const [tagDelete, setTagDelete] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState('');

  const [shares, setShares] = useState<Share[]>([]);
  const [revoking, setRevoking] = useState<Share | null>(null);
  const [note, setNote] = useState('');
  const [copied, setCopied] = useState('');
  const loadShares = useCallback(async () => {
    const r = await api?.listShares();
    if (r?.ok) setShares(r.data.shares);
  }, [api]);
  useEffect(() => { void loadShares(); }, [loadShares]);

  const open = (item: Item) => { setNote(''); setCopied(''); setSheet(item); };
  const close = () => { setSheet(null); setCreating(null); setRenaming(null); setDeleting(null); setMode(''); setDest(''); setTagDelete(null); setDialogError(''); };
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); close(); } catch (e) { setDialogError(message(e)); } };

  async function share(d: DeckWithCount) {
    if (d.count > 1000) { setNote('Bộ quá 1.000 thẻ, hãy tách nhỏ rồi chia sẻ.'); return; }
    setNote('Đang tạo link…');
    // The server shares its own copy, so this browser's changes go up first.
    if (!(await sync!.syncNow()).ok) { setNote('Cần mạng để chia sẻ bộ.'); return; }
    const r = await api!.createShare(d.id);
    if (!r.ok) { setNote('Không chia sẻ được, thử lại.'); return; }
    await loadShares();
    setNote('Link đã sẵn sàng.');
  }
  async function revoke() {
    const id = revoking!.id;
    setRevoking(null);
    const r = await api!.deleteShare(id);
    setNote(r.ok ? '' : 'Không thu hồi được, thử lại.');
    await loadShares();
  }
  const copy = (id: string) => void navigator.clipboard?.writeText(shareLink(id)).then(() => setCopied(id), () => {});

  const shared = (deckId: string) => shares.find((s) => s.deck_id === deckId);
  const orphans = data ? shares.filter((s) => !data.decks.some((d) => d.id === s.deck_id)) : [];
  const deleteDisabled = !!deleting && deleting.count > 0 && (mode === '' || (mode === 'move' && !dest));

  const rename = (e: FormEvent) => {
    e.preventDefault();
    const { item, value } = renaming!;
    void run(() => ('deck' in item ? store.renameDeck(item.deck.id, value) : store.renameTag(item.tag, value)));
  };
  const create = (e: FormEvent) => {
    e.preventDefault();
    if (creating?.trim()) void run(() => store.createDeck(creating));
  };

  const sheetName = sheet && ('deck' in sheet ? sheet.deck.name : sheet.tag);
  const sheetShare = sheet && 'deck' in sheet ? shared(sheet.deck.id) : undefined;

  return (
    <div className="decks-page" data-tab={tab}>
      <div className="page-head">
        <Link className="back" to="/cards" aria-label="Về danh sách thẻ">←</Link>
        <h1>Bộ thẻ và tag</h1>
        <button onClick={() => setCreating('')}>Bộ mới</button>
      </div>
      <State loading={loading} error={error} onRetry={retry} emptyView={null}>
        <div className="tabs">
          <Link to="/decks" replace aria-current={tab === 'decks' ? 'true' : undefined}>Bộ thẻ ({data?.decks.length})</Link>
          <Link to="/decks?tab=tags" replace aria-current={tab === 'tags' ? 'true' : undefined}>Tag ({data?.tags.length})</Link>
        </div>

        <section className="decks-section" aria-label="Bộ thẻ">
          <ul className="deck-grid">
            {data?.decks.map((d) => {
              const due = data.due.get(d.id) ?? 0;
              return (
                <li key={d.id} className="card deck-card">
                  <div className="deck-main">
                    <Link className="deck-name" to={`/cards?deck=${d.id}`}>{d.name}</Link>
                    <p className="muted">{d.count} thẻ{db && d.count > 0 && (due ? ` · ${due} đến hạn` : ' · không có thẻ đến hạn')}</p>
                    {shared(d.id) && <span className="chip">Đang chia sẻ</span>}
                  </div>
                  {due > 0 && <Link className="button primary" aria-label={`Ôn bộ ${d.name}`} to={`/review?deck=${d.id}`}>Ôn</Link>}
                  <More of={`bộ ${d.name}`} onClick={() => open({ deck: d })} />
                </li>
              );
            })}
            {orphans.map((s) => (
              <li key={s.id} className="card deck-card">
                <div className="deck-main">
                  <span className="deck-name">{s.name}</span>
                  <p className="muted">Bộ đã xoá, link {s.count} thẻ vẫn mở được</p>
                </div>
                <button className="danger" aria-label={`Thu hồi link ${s.name}`} onClick={() => setRevoking(s)}>Thu hồi</button>
              </li>
            ))}
          </ul>
          {note && !sheet && <p role="status">{note}</p>}
        </section>

        <section className="tags-section" aria-label="Tag">
          <h2>Tag</h2>
          {data?.tags.length === 0 ? <p className="muted">Chưa có tag</p> : (
            <ul className="deck-grid">
              {data?.tags.map((t) => (
                <li key={t.tag} className="card deck-card">
                  <div className="deck-main">
                    <Link className="deck-name" to={`/cards?tag=${encodeURIComponent(t.tag)}`}>{t.tag}</Link>
                    <p className="muted">{t.count} thẻ</p>
                  </div>
                  <More of={`tag ${t.tag}`} onClick={() => open(t)} />
                </li>
              ))}
            </ul>
          )}
        </section>
      </State>

      {sheet && (
        <Modal className="sheet" label={sheetName!} onClose={close}>
          <h2>{sheetName}</h2>
          <p className="muted">{'deck' in sheet ? sheet.deck.count : sheet.count} thẻ</p>
          {sheetShare && (
            <>
              <input type="text" readOnly aria-label={`Link chia sẻ ${sheetShare.name}`} value={shareLink(sheetShare.id)} onFocus={(e) => e.target.select()} />
              <p className="muted">Người được mời có link chép được từ, nghĩa, phiên âm và ví dụ.</p>
            </>
          )}
          {note && <p role="status">{note}</p>}
          <div className="actions-list">
            <Link to={'deck' in sheet ? `/cards?deck=${sheet.deck.id}` : `/cards?tag=${encodeURIComponent(sheet.tag)}`}>Xem thẻ</Link>
            <button onClick={() => { setRenaming({ item: sheet, value: sheetName! }); setSheet(null); }}>Đổi tên</button>
            {'deck' in sheet && api && !sheetShare && <button disabled={!sheet.deck.count} onClick={() => void share(sheet.deck)}>Chia sẻ</button>}
            {'deck' in sheet && sheetShare && (
              <>
                <button onClick={() => copy(sheetShare.id)}>{copied === sheetShare.id ? 'Đã chép' : 'Chép link'}</button>
                <button onClick={() => void share(sheet.deck)}>Cập nhật nội dung link</button>
                <button onClick={() => { setRevoking(sheetShare); setSheet(null); }}>Thu hồi link</button>
              </>
            )}
            {'deck' in sheet && !sheet.deck.is_default && <button className="danger" onClick={() => { setDeleting(sheet.deck); setSheet(null); }}>Xoá bộ</button>}
            {!('deck' in sheet) && <button className="danger" onClick={() => { setTagDelete(sheet.tag); setSheet(null); }}>Xoá tag</button>}
          </div>
          <button onClick={close}>Đóng</button>
        </Modal>
      )}

      {creating !== null && (
        <Modal label="Bộ mới" onClose={close}>
          <h2>Bộ mới</h2>
          <form className="stack" onSubmit={create}>
            <label>Tên bộ mới <input type="text" data-autofocus value={creating} onChange={(e) => setCreating(e.target.value)} /></label>
            {dialogError && <p role="alert" className="error">{dialogError}</p>}
            <div className="row end">
              <button type="button" onClick={close}>Huỷ</button>
              <button type="submit" className="primary" disabled={!creating.trim()}>Tạo bộ</button>
            </div>
          </form>
        </Modal>
      )}

      {renaming && (
        <Modal label="Đổi tên" onClose={close}>
          <h2>Đổi tên</h2>
          {!('deck' in renaming.item) && <p className="muted">Thẻ đã có tag mới sẽ được gộp.</p>}
          <form className="stack" onSubmit={rename}>
            <label>{'deck' in renaming.item ? 'Tên mới' : 'Tên tag mới'} <input type="text" data-autofocus value={renaming.value} onChange={(e) => setRenaming({ ...renaming, value: e.target.value })} /></label>
            {dialogError && <p role="alert" className="error">{dialogError}</p>}
            <div className="row end">
              <button type="button" onClick={close}>Huỷ</button>
              <button type="submit" className="primary" disabled={!renaming.value.trim()}>{'deck' in renaming.item ? 'Lưu tên' : 'Đổi tên'}</button>
            </div>
          </form>
        </Modal>
      )}

      <Confirm open={!!deleting} danger title={`Xoá bộ “${deleting?.name ?? ''}”?`} confirmLabel="Xoá bộ" confirmDisabled={deleteDisabled}
        body={deleting && deleting.count > 0 ? `Bộ còn ${deleting.count} thẻ. Chọn cách xử lý các thẻ này.` : 'Bộ đang trống.'}
        onConfirm={() => void run(() => store.deleteDeck(deleting!.id, deleting!.count === 0 ? undefined : mode === 'move' ? { moveTo: dest } : { deleteCards: true }))} onCancel={close}>
        {deleting && deleting.count > 0 && (
          <div style={{ display: 'grid', gap: '.5rem' }}>
            <label><input type="radio" name="deck-mode" checked={mode === 'move'} onChange={() => setMode('move')} /> Chuyển thẻ sang bộ khác</label>
            <label>Bộ đích
              <select disabled={mode !== 'move'} value={dest} onChange={(e) => setDest(e.target.value)}>
                <option value="">Chọn bộ</option>
                {data?.decks.filter((d) => d.id !== deleting.id).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </label>
            <label><input type="radio" name="deck-mode" checked={mode === 'delete'} onChange={() => setMode('delete')} /> Xoá cả {deleting.count} thẻ</label>
          </div>
        )}
        {dialogError && <p role="alert" className="error">{dialogError}</p>}
      </Confirm>

      <Confirm open={!!tagDelete} danger title={`Xoá tag “${tagDelete ?? ''}”?`} body="Tag sẽ được gỡ khỏi mọi thẻ; thẻ không bị xoá." confirmLabel="Xoá tag"
        onConfirm={() => void run(() => store.deleteTag(tagDelete!))} onCancel={close}>
        {dialogError && <p role="alert" className="error">{dialogError}</p>}
      </Confirm>

      <Confirm open={!!revoking} danger title={`Thu hồi link “${revoking?.name ?? ''}”?`} body="Link sẽ hết dùng được. Người đã chép vẫn giữ bản của họ." confirmLabel="Thu hồi"
        onConfirm={() => void revoke()} onCancel={() => setRevoking(null)} />
    </div>
  );
}
