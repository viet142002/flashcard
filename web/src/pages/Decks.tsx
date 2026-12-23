import { useCallback, useEffect, useState } from 'react';
import { DeckShares } from '../components/DeckShares';
import type { Api, Share } from '../lib/api';
import type { Sync } from '../lib/sync';
import { Confirm } from '../components/Confirm';
import { State } from '../components/State';
import type { DeckWithCount, Store } from '../lib/store';
import { useLive } from '../lib/useLive';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Có lỗi xảy ra.');

export function Decks({ store, api, sync }: { store: Store; api?: Api; sync?: Sync }) {
  const [shares, setShares] = useState<Share[]>([]);
  const [shareNote, setShareNote] = useState('');
  const loadShares = useCallback(async () => {
    const r = await api?.listShares();
    if (r?.ok) setShares(r.data.shares);
  }, [api]);
  useEffect(() => { void loadShares(); }, [loadShares]);
  async function share(d: DeckWithCount) {
    if (d.count > 1000) { setShareNote('Bộ quá 1.000 thẻ, hãy tách nhỏ rồi chia sẻ.'); return; }
    setShareNote('Đang tạo link…');
    // The server shares its own copy, so this browser's changes go up first.
    if (!(await sync!.syncNow()).ok) { setShareNote('Cần mạng để chia sẻ bộ.'); return; }
    const r = await api!.createShare(d.id);
    if (!r.ok) { setShareNote('Không chia sẻ được, thử lại.'); return; }
    setShareNote('');
    await loadShares();
  }
  async function unshare(id: string) {
    const r = await api!.deleteShare(id);
    setShareNote(r.ok ? '' : 'Không thu hồi được, thử lại.');
    await loadShares();
  }
  const { data, error, loading, retry } = useLive(async () => ({ decks: await store.listDecks(), tags: await store.listTags() }), [store]);
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);
  const [pageError, setPageError] = useState('');
  const [deleting, setDeleting] = useState<DeckWithCount | null>(null);
  const [mode, setMode] = useState<'' | 'move' | 'delete'>('');
  const [dest, setDest] = useState('');
  const [tagRename, setTagRename] = useState<{ tag: string; value: string } | null>(null);
  const [tagDelete, setTagDelete] = useState<string | null>(null);
  const [dialogError, setDialogError] = useState('');

  const guard = async (fn: () => Promise<void>, onError: (m: string) => void) => { try { await fn(); } catch (e) { onError(message(e)); } };
  const closeDeckDialog = () => { setDeleting(null); setMode(''); setDest(''); setDialogError(''); };

  const create = () => guard(async () => { await store.createDeck(newName); setNewName(''); setPageError(''); }, setPageError);
  const saveName = () => guard(async () => { await store.renameDeck(renaming!.id, renaming!.value); setRenaming(null); setPageError(''); }, setPageError);
  const removeDeck = () => guard(async () => {
    const d = deleting!;
    await store.deleteDeck(d.id, d.count === 0 ? undefined : mode === 'move' ? { moveTo: dest } : { deleteCards: true });
    closeDeckDialog();
  }, setDialogError);
  const renameTag = () => guard(async () => { await store.renameTag(tagRename!.tag, tagRename!.value); setTagRename(null); setDialogError(''); }, setDialogError);
  const removeTag = () => guard(async () => { await store.deleteTag(tagDelete!); setTagDelete(null); setDialogError(''); }, setDialogError);

  const deleteDisabled = !!deleting && deleting.count > 0 && (mode === '' || (mode === 'move' && !dest));

  return (
    <>
      <h1>Bộ thẻ và tag</h1>
      <State loading={loading} error={error} onRetry={retry} emptyView={null}>
        <section>
          <h2>Bộ thẻ</h2>
          {pageError && <p role="alert" className="error">{pageError}</p>}
          <div className="row" style={{ marginBottom: '1rem' }}>
            <label className="grow">Tên bộ mới <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} /></label>
            <button className="primary" disabled={!newName.trim()} onClick={() => void create()}>Tạo bộ</button>
          </div>
          <ul className="card" style={{ listStyle: 'none', margin: 0, padding: '0 1rem' }}>
            {data?.decks.map((d) => (
              <li key={d.id} className="list-row share-row">
                {renaming?.id === d.id ? (
                  <>
                    <input type="text" className="grow" aria-label={`Tên mới của bộ ${d.name}`} value={renaming.value} onChange={(e) => setRenaming({ id: d.id, value: e.target.value })} />
                    <button className="primary" onClick={() => void saveName()}>Lưu tên</button>
                    <button onClick={() => { setRenaming(null); setPageError(''); }}>Huỷ</button>
                  </>
                ) : (
                  <>
                    <span className="grow">{d.name}</span>
                    <span className="muted">{d.count} thẻ</span>
                    <button aria-label={`Đổi tên ${d.name}`} onClick={() => setRenaming({ id: d.id, value: d.name })}>Đổi tên</button>
                    {api && <button aria-label={`Chia sẻ ${d.name}`} disabled={!d.count} onClick={() => void share(d)}>Chia sẻ</button>}
                    {!d.is_default && <button className="danger" aria-label={`Xoá ${d.name}`} onClick={() => setDeleting(d)}>Xoá</button>}
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>

        {shareNote && <p role="status">{shareNote}</p>}
        <DeckShares shares={shares} onRemove={unshare} />

        <section>
          <h2>Tag</h2>
          {data?.tags.length === 0 ? <p className="muted">Chưa có tag</p> : (
            <ul className="card" style={{ listStyle: 'none', margin: 0, padding: '0 1rem' }}>
              {data?.tags.map((t) => (
                <li key={t.tag} className="list-row share-row">
                  <span className="grow">{t.tag}</span>
                  <span className="muted">{t.count} thẻ</span>
                  <button aria-label={`Đổi tên tag ${t.tag}`} onClick={() => { setDialogError(''); setTagRename({ tag: t.tag, value: t.tag }); }}>Đổi tên</button>
                  <button className="danger" aria-label={`Xoá tag ${t.tag}`} onClick={() => { setDialogError(''); setTagDelete(t.tag); }}>Xoá</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </State>

      <Confirm open={!!deleting} danger title={`Xoá bộ “${deleting?.name ?? ''}”?`} confirmLabel="Xoá bộ" confirmDisabled={deleteDisabled}
        body={deleting && deleting.count > 0 ? `Bộ còn ${deleting.count} thẻ. Chọn cách xử lý các thẻ này.` : 'Bộ đang trống.'}
        onConfirm={() => void removeDeck()} onCancel={closeDeckDialog}>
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

      <Confirm open={!!tagRename} title={`Đổi tên tag “${tagRename?.tag ?? ''}”`} body="Thẻ đã có tag mới sẽ được gộp." confirmLabel="Đổi tên"
        confirmDisabled={!tagRename?.value.trim()} onConfirm={() => void renameTag()} onCancel={() => { setTagRename(null); setDialogError(''); }}>
        <label>Tên tag mới <input type="text" value={tagRename?.value ?? ''} onChange={(e) => setTagRename((t) => (t ? { ...t, value: e.target.value } : t))} /></label>
        {dialogError && <p role="alert" className="error">{dialogError}</p>}
      </Confirm>

      <Confirm open={!!tagDelete} danger title={`Xoá tag “${tagDelete ?? ''}”?`} body="Tag sẽ được gỡ khỏi mọi thẻ; thẻ không bị xoá." confirmLabel="Xoá tag"
        onConfirm={() => void removeTag()} onCancel={() => { setTagDelete(null); setDialogError(''); }} />
    </>
  );
}
