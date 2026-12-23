import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router';
import { dueLabel } from '../lib/schedule';
import { Confirm } from '../components/Confirm';
import { State } from '../components/State';
import { Modal } from '../components/Modal';
import { EXTENSION_URL } from '../config';
import { SpeakButton } from '../components/SpeakButton';
import { Icon } from '../components/Icon';
import type { LookupResult } from '../lib/api';
import { isKnown, parseMeanings, type CardFilter, type Store } from '../lib/store';
import { useLive } from '../lib/useLive';
import type { Reply } from '../types';

export interface CardsProps {
  store: Store;
  lookup(word: string): Promise<Reply<LookupResult>>;
  speak?(text: string): void;
  undoMs?: number;
}

const NO_FILTER: CardFilter = {};
const PAGE_SIZE = 20;

type Sort = 'recent' | 'word' | 'due' | 'lapses';

export function Cards({ store, lookup, speak, undoMs = 5000 }: CardsProps) {
  const [sort, setSort] = useState<Sort>('recent');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const state = useLocation().state as { undoIds?: string[] } | null;
  // A deck or tag opened from the Decks screen arrives already filtered.
  const [params] = useSearchParams();
  const [filter, setFilter] = useState<CardFilter>(() => ({ deckId: params.get('deck') ?? undefined, tag: params.get('tag') ?? undefined }));
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState(false);
  const [moveTo, setMoveTo] = useState('');
  const [adding, setAdding] = useState(false);
  const [toast, setToast] = useState<{ ids: string[] } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  // Arriving from a card that was just deleted on its detail page: offer the same undo.
  const arrival = state?.undoIds;
  useEffect(() => {
    if (!arrival?.length) return;
    setToast({ ids: arrival });
    timer.current = setTimeout(() => setToast(null), undoMs);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data, error, loading, retry } = useLive(async () => ({
    all: (await store.listCards(NO_FILTER)).length,
    due: (await store.listCards({ status: 'due' })).length,
    cards: await store.listCards(filter),
    decks: await store.listDecks(),
    tags: await store.listTags(),
    states: await store.statesById(),
  }), [store, filter]);

  const [page, setPage] = useState(0);
  const set = (patch: Partial<CardFilter>) => { setFilter((f) => ({ ...f, ...patch })); setPage(0); };
  const total = data?.cards.length ?? 0;
  // The store already returns the most recently changed first.
  const cards = [...(data?.cards ?? [])];
  const stateOf = (id: string) => data?.states.get(id);
  if (sort === 'word') cards.sort((a, b) => a.word.localeCompare(b.word));
  if (sort === 'due') cards.sort((a, b) => (stateOf(a.id)?.due_at ?? Infinity) - (stateOf(b.id)?.due_at ?? Infinity));
  if (sort === 'lapses') cards.sort((a, b) => (stateOf(b.id)?.lapses ?? 0) - (stateOf(a.id)?.lapses ?? 0));
  const allSelected = total > 0 && cards.every((c) => selected.has(c.id));
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pages - 1); // deleting can leave the page past the end
  const toggle = (id: string) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const hasFilter = Object.values(filter).some(Boolean);
  // Deck and tag are the two filters a review can be limited to; with any other filter the list would not match it.
  const scope = filter.query || filter.status ? '' : new URLSearchParams([...(filter.deckId ? [['deck', filter.deckId]] : []), ...(filter.tag ? [['tag', filter.tag]] : [])]).toString();

  async function remove() {
    const ids = [...selected];
    setConfirming(false);
    await store.deleteCards(ids);
    setSelected(new Set());
    setToast({ ids });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), undoMs);
  }
  async function undo() {
    if (!toast) return;
    if (timer.current) clearTimeout(timer.current);
    await store.restoreCards(toast.ids);
    setToast(null);
  }
  async function move() {
    await store.moveCards([...selected], moveTo);
    setSelected(new Set());
    setMoveTo('');
  }

  const deckName = (id: string) => data?.decks.find((d) => d.id === id)?.name ?? '';
  const stopSelecting = () => { setSelecting(false); setSelected(new Set()); };
  const emptyAll = <div className="card"><p>Chưa có thẻ nào.</p><p className="muted">Cài extension rồi bôi đen một từ khi đọc web, hoặc bấm “Thêm thẻ”.</p><p><a href={EXTENSION_URL}>Tải extension</a></p></div>;
  const chips: [CardFilter['status'], string][] = [[undefined, `Tất cả ${data?.all ?? ''}`], ['due', `Đến hạn ${data?.due ?? ''}`], ['new', 'Mới'], ['lapsed', 'Hay quên']];

  return (
    <div className="cards-page">
      <div className="screen-head">
        <h1>Thẻ</h1>
        <button className="icon-button" aria-label="Thêm thẻ" onClick={() => setAdding(true)}><Icon name="plus" /></button>
        <button className="icon-button" aria-label="Thêm thao tác" onClick={() => setMenu(true)}><Icon name="more" /></button>
      </div>

      <div className="search-line">
        <label className="search"><span className="visually-hidden">Tìm từ hoặc nghĩa</span>
          <input type="search" placeholder="Tìm từ hoặc nghĩa" value={filter.query ?? ''} onChange={(e) => set({ query: e.target.value })} />
        </label>
        <button className="icon-button" aria-label="Bộ lọc" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((v) => !v)}><Icon name="filter" /></button>
      </div>
      <div className="chips">
        {chips.map(([status, label]) => <button key={label} aria-pressed={filter.status === status} onClick={() => set({ status })}>{label.trim()}</button>)}
      </div>
      {scope && <p><Link to={`/review?${scope}`}>Ôn phần đang lọc</Link></p>}

      <div className={filtersOpen ? 'filter-panel open' : 'filter-panel'}>
        <label>Bộ
          <select value={filter.deckId ?? ''} onChange={(e) => set({ deckId: e.target.value || undefined })}>
            <option value="">Tất cả bộ</option>
            {data?.decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label>Tag
          <select value={filter.tag ?? ''} onChange={(e) => set({ tag: e.target.value || undefined })}>
            <option value="">Tất cả tag</option>
            {data?.tags.map((t) => <option key={t.tag} value={t.tag}>{t.tag} ({t.count})</option>)}
          </select>
        </label>
        <label>Trạng thái
          <select value={filter.status ?? ''} onChange={(e) => set({ status: (e.target.value || undefined) as CardFilter['status'] })}>
            <option value="">Tất cả</option>
            <option value="new">Mới</option>
            <option value="learning">Đang học</option>
            <option value="due">Đến hạn</option>
            <option value="lapsed">Hay quên</option>
          </select>
        </label>
        <label>Sắp xếp
          <select value={sort} onChange={(e) => { setSort(e.target.value as Sort); setPage(0); }}>
            <option value="recent">Mới sửa</option>
            <option value="word">A–Z</option>
            <option value="due">Đến hạn sớm</option>
            <option value="lapses">Quên nhiều</option>
          </select>
        </label>
        <button className="primary" onClick={() => setFiltersOpen(false)}>Xem {total} thẻ</button>
      </div>

      {selecting && (
        <div className="card select-bar">
          <label className="check grow">
            <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(cards.map((c) => c.id)))} />
            Chọn tất cả {total} thẻ
          </label>
          <button onClick={stopSelecting}>Xong</button>
        </div>
      )}
      {selected.size > 0 && (
        <div className="card select-bar">
          <strong className="grow">Đã chọn {selected.size}</strong>
          <label>Chuyển sang bộ
            <select value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
              <option value="">Chọn bộ</option>
              {data?.decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
          <button disabled={!moveTo} onClick={() => void move()}>Chuyển</button>
          <button className="danger" onClick={() => setConfirming(true)}>Xoá</button>
        </div>
      )}

      <State loading={loading} error={error} onRetry={retry} empty={data?.all === 0} emptyView={emptyAll}>
        {data && data.cards.length === 0 ? (
          <div className="card">
            <p>Không có thẻ khớp.</p>
            {hasFilter && <button onClick={() => set({ query: undefined, deckId: undefined, tag: undefined, status: undefined })}>Xoá bộ lọc</button>}
          </div>
        ) : (
          <>
          <ul key={current} className="card-list">
            {data && cards.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map((c) => {
              const s = data.states.get(c.id);
              const meta = isKnown(c) ? 'Đã thuộc' : dueLabel(s, Date.now());
              return (
                <li key={c.id} className="card card-row">
                  {selecting && <input type="checkbox" aria-label={`Chọn ${c.word}`} checked={selected.has(c.id)} onChange={() => toggle(c.id)} />}
                  <div className="card-main">
                    <span><Link className="en" to={`/cards/${c.id}`}>{c.word}</Link>{meta === 'Đến hạn' && <span className="due-dot" aria-hidden="true" />}</span>
                    <span>{parseMeanings(c.meaning_vi)[0] ?? ''}</span>
                    <span className="card-meta muted"><span>{deckName(c.deck_id)}</span><span>{meta}</span></span>
                  </div>
                  {speak && <SpeakButton label={`Nghe ${c.word}`} onSpeak={() => speak(c.word)} />}
                </li>
              );
            })}
          </ul>
          {pages > 1 && (
            <div className="pager" role="group" aria-label="Phân trang">
              <button disabled={current === 0} onClick={() => setPage(current - 1)}>Trang trước</button>
              <span aria-live="polite">Trang {current + 1} / {pages}, {total} thẻ</span>
              <button disabled={current === pages - 1} onClick={() => setPage(current + 1)}>Trang sau</button>
            </div>
          )}
          </>
        )}
      </State>

      <Confirm open={confirming} danger title={`Xoá ${selected.size} thẻ?`} body="Bạn có 5 giây để hoàn tác sau khi xoá." confirmLabel="Xoá"
        onConfirm={() => void remove()} onCancel={() => setConfirming(false)} />

      {toast && (
        <div className="toast" role="status">
          <span>Đã xoá {toast.ids.length} thẻ</span>
          <button onClick={() => void undo()}>Hoàn tác</button>
        </div>
      )}

      {menu && (
        <Modal className="sheet" label="Thao tác với thẻ" onClose={() => setMenu(false)}>
          <div className="actions-list">
            <button onClick={() => { setSelecting(true); setMenu(false); }}>Chọn nhiều</button>
            <Link to="/decks">Bộ thẻ và tag</Link>
            <Link to="/import">Nhập và xuất</Link>
          </div>
          <button onClick={() => setMenu(false)}>Đóng</button>
        </Modal>
      )}
      {adding && <AddDialog store={store} lookup={lookup} defaultDeckId={data?.decks.find((d) => d.is_default)?.id ?? data?.decks[0]?.id ?? ''} decks={data?.decks ?? []} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddDialog({ store, lookup, decks, defaultDeckId, onClose }: {
  store: Store; lookup: CardsProps['lookup']; decks: { id: string; name: string }[]; defaultDeckId: string; onClose(): void;
}) {
  const [word, setWord] = useState('');
  const [meanings, setMeanings] = useState('');
  const [ipa, setIpa] = useState('');
  // What the dictionary said, and for which word: none of it may follow the user to a different word.
  const [found, setFound] = useState<{ word: string; lemma: string; ipa: string; example: string } | null>(null);
  const typed = useRef('');
  const [deckId, setDeckId] = useState(defaultDeckId);
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [duplicate, setDuplicate] = useState<{ id: string; word: string; meaning_vi: string } | null>(null);

  const lines = meanings.split('\n').map((m) => m.trim()).filter(Boolean);

  function changeWord(next: string) {
    setWord(next);
    setDuplicate(null);
    setError('');
    typed.current = next.trim();
    if (found && found.word !== next.trim()) {
      setSuggestions([]); setNote('');
      if (ipa === found.ipa) setIpa('');
      setFound(null);
    }
  }
  async function search() {
    const asked = word.trim();
    typed.current = asked;
    setNote(''); setSuggestions([]);
    const r = await lookup(asked);
    if (typed.current !== asked) return; // the word changed while we waited
    if (!r.ok || !r.data.found) { setNote('Không tra được từ điển, bạn vẫn có thể tự gõ nghĩa.'); return; }
    setSuggestions([...new Set(r.data.entries.flatMap((e) => e.meanings))]);
    if (r.data.ipa) setIpa(r.data.ipa);
    setFound({ word: asked, lemma: r.data.lemma, ipa: r.data.ipa, example: r.data.entries.flatMap((e) => e.examples)[0] ?? '' });
  }
  // `anyway`: the user saw the duplicate warning and still wants a second card.
  async function save(anyway = false) {
    try {
      const old = anyway ? undefined : await store.findDuplicate(word, found?.lemma);
      if (old) { setDuplicate(old); return; }
      await store.createCard({ deckId: deckId || defaultDeckId, word, meanings: lines, ipa, example: found?.example ?? '', lemma: found?.lemma });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được thẻ.');
    }
  }
  async function merge() {
    try {
      await store.addMeanings(duplicate!.id, lines);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Không lưu được thẻ.');
    }
  }

  return (
    <Modal label="Thêm thẻ" onClose={onClose}>
        <h2 style={{ margin: 0 }}>Thêm thẻ</h2>
        <label>Từ <input type="text" data-autofocus value={word} onChange={(e) => changeWord(e.target.value)} /></label>
        <button disabled={!word.trim()} onClick={() => void search()}>Tra từ điển</button>
        {note && <p className="muted">{note}</p>}
        {suggestions.length > 0 && (
          <div className="row" style={{ flexWrap: 'wrap' }}>
            {suggestions.map((m) => <button key={m} onClick={() => setMeanings((v) => (v ? `${v}\n${m}` : m))}>+ {m}</button>)}
          </div>
        )}
        <label>Nghĩa (mỗi dòng một nghĩa) <textarea rows={3} value={meanings} onChange={(e) => setMeanings(e.target.value)} /></label>
        <label>Phiên âm <input type="text" value={ipa} onChange={(e) => setIpa(e.target.value)} /></label>
        <label>Bộ
          <select value={deckId} onChange={(e) => setDeckId(e.target.value)}>
            {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        {duplicate && <p role="alert">Đã có thẻ “{duplicate.word}”: {parseMeanings(duplicate.meaning_vi).join('; ')}</p>}
        {error && <p role="alert" className="error">{error}</p>}
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button onClick={onClose}>Huỷ</button>
          {duplicate ? (
            <>
              <button disabled={lines.length === 0} onClick={() => void save(true)}>Tạo thẻ mới</button>
              <button className="primary" disabled={lines.length === 0} onClick={() => void merge()}>Thêm vào thẻ cũ</button>
            </>
          ) : (
            <button className="primary" disabled={!word.trim() || lines.length === 0 || !(deckId || defaultDeckId)} onClick={() => void save()}>Lưu thẻ</button>
          )}
        </div>
    </Modal>
  );
}
