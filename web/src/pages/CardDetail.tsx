import { useState } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { Confirm } from '../components/Confirm';
import { Sentence } from '../components/Sentence';
import { SpeakButton } from '../components/SpeakButton';
import { Icon } from '../components/Icon';
import { dueLabel } from '../lib/schedule';
import { State } from '../components/State';
import { isKnown, parseMeanings, validateCard, withKnown, type DeckWithCount, type Store } from '../lib/store';
import { useLive } from '../lib/useLive';
import type { Card, ReviewState } from '../types';

export interface CardDetailProps {
  store: Store;
  speak(text: string): void;
  openUrl(url: string): void;
}

export function CardDetail({ store, speak, openUrl }: CardDetailProps) {
  const { id = '' } = useParams();
  const { data, error, loading, retry } = useLive(async () => ({
    card: await store.getCard(id), state: await store.getState(id), decks: await store.listDecks(),
  }), [store, id]);
  const missing = !data?.card || data.card.deleted_at !== null;
  return (
    <State loading={loading} error={error} onRetry={retry} empty={missing}
      emptyView={<div className="card"><p>Không tìm thấy thẻ</p><Link to="/cards">Về danh sách thẻ</Link></div>}>
      {data?.card && !missing && <Editor key={data.card.id} card={data.card} state={data.state} decks={data.decks} store={store} speak={speak} openUrl={openUrl} />}
    </State>
  );
}

interface Form { word: string; meanings: string[]; ipa: string; example: string; source_sentence: string; sentence_vi: string; source_url: string; deck_id: string; tags: string }
const toForm = (c: Card): Form => ({
  word: c.word, meanings: parseMeanings(c.meaning_vi), ipa: c.ipa, example: c.example, source_sentence: c.source_sentence, sentence_vi: c.sentence_vi ?? '',
  source_url: c.source_url, deck_id: c.deck_id, tags: c.tags,
});

function Editor({ card, state, decks, store, speak, openUrl }: { card: Card; state: ReviewState | undefined; decks: DeckWithCount[] } & Pick<CardDetailProps, 'store' | 'speak' | 'openUrl'>) {
  const navigate = useNavigate();
  const [base, setBase] = useState(() => toForm(card));
  const [form, setForm] = useState(base);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [leaving, setLeaving] = useState(false);

  const dirty = JSON.stringify(form) !== JSON.stringify(base);
  const blocker = useBlocker(dirty && !leaving);
  const candidate: Card = { ...card, ...form, meaning_vi: JSON.stringify(form.meanings.map((m) => m.trim()).filter(Boolean)) };
  const problem = dirty ? validateCard(candidate) : null;
  const set = <K extends keyof Form>(k: K, v: Form[K]) => { setForm((f) => ({ ...f, [k]: v })); setSaved(false); };

  async function save() {
    try {
      await store.saveCard(candidate);
      setBase(form); setSaved(true); setSaveError('');
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Không lưu được thẻ.');
    }
  }
  // FR-32: saved at once, on the stored card, so unsaved edits in the form stay unsaved.
  async function toggleKnown() {
    const known = !isKnown(card);
    try {
      await store.saveCard({ ...card, tags: withKnown(card.tags, known) });
      setBase((b) => ({ ...b, tags: withKnown(b.tags, known) }));
      setForm((f) => ({ ...f, tags: withKnown(f.tags, known) }));
      setSaveError('');
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Không lưu được thẻ.');
    }
  }
  async function remove() {
    setLeaving(true);
    await store.deleteCards([card.id]);
    navigate('/cards', { state: { undoIds: [card.id] } });
  }

  return (
    <div className="detail">
      <div className="screen-head">
        <button className="icon-button" aria-label="Quay lại danh sách" onClick={() => navigate('/cards')}><Icon name="back" /></button>
        <span className="grow" />
        {/^https?:\/\//i.test(card.source_url) && <button className="icon-button" aria-label="Mở trang gốc" onClick={() => openUrl(card.source_url)}><Icon name="external" /></button>}
        <button className="icon-button danger" aria-label="Xoá thẻ" onClick={() => setDeleting(true)}><Icon name="trash" /></button>
      </div>

      <div className="detail-top">
        <div className="word-line">
          <h1 className="en">{card.word}</h1>
          <SpeakButton label="Nghe" onSpeak={() => speak(form.word)} />
        </div>
        {form.ipa && <p className="muted">{form.ipa}</p>}
        <p className="muted stats-line">
          <span>Đã ôn {state?.reps ?? 0} lần</span>
          <span>Quên {state?.lapses ?? 0} lần</span>
          <span>{isKnown(card) ? 'Đã thuộc, không ôn nữa' : state && state.reps > 0 ? dueLabel(state, Date.now()) : 'Chưa ôn'}</span>
        </p>
        <button type="button" onClick={() => void toggleKnown()}>{isKnown(card) ? 'Học lại' : 'Đánh dấu đã thuộc'}</button>
      </div>

      <div className="form">
        <h2 className="group">Nghĩa</h2>
        <div className="card stack">
          {form.meanings.map((m, i) => (
            <div className="row" key={i}>
              <input type="text" aria-label={`Nghĩa ${i + 1}`} value={m} onChange={(e) => set('meanings', form.meanings.map((x, j) => (j === i ? e.target.value : x)))} />
              <button className="icon-button" aria-label={`Xoá nghĩa ${i + 1}`} onClick={() => set('meanings', form.meanings.filter((_, j) => j !== i))}><Icon name="trash" /></button>
            </div>
          ))}
          <button onClick={() => set('meanings', [...form.meanings, ''])}>Thêm nghĩa</button>
        </div>

        <h2 className="group">Từ</h2>
        <div className="card stack">
          <label>Từ <input type="text" value={form.word} onChange={(e) => set('word', e.target.value)} /></label>
          <label>Phiên âm <input type="text" value={form.ipa} onChange={(e) => set('ipa', e.target.value)} /></label>
        </div>

        <h2 className="group">Ngữ cảnh</h2>
        <div className="card stack">
          {form.source_sentence && <p className="en"><Sentence text={form.source_sentence} word={form.word} /></p>}
          <label>Ví dụ <textarea rows={2} value={form.example} onChange={(e) => set('example', e.target.value)} /></label>
          <label>Câu gốc <textarea rows={2} value={form.source_sentence} onChange={(e) => set('source_sentence', e.target.value)} /></label>
          <label>Nghĩa câu gốc <textarea rows={2} value={form.sentence_vi} onChange={(e) => set('sentence_vi', e.target.value)} /></label>
          <label>Link trang <input type="text" value={form.source_url} onChange={(e) => set('source_url', e.target.value)} /></label>
        </div>

        <h2 className="group">Phân loại</h2>
        <div className="card stack">
          <label>Bộ
            <select value={form.deck_id} onChange={(e) => set('deck_id', e.target.value)}>
              {decks.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </label>
          <label>Tag <input type="text" value={form.tags} onChange={(e) => set('tags', e.target.value)} /></label>
        </div>

        <div className="savebar">
          {(problem || saveError) && <p role="alert" className="error">{problem ?? saveError}</p>}
          {saved && <p role="status">Đã lưu</p>}
          <button className="primary" disabled={!dirty || !!problem} onClick={() => void save()}>Lưu</button>
        </div>
      </div>

      <Confirm open={deleting} danger title="Xoá thẻ này?" body="Bạn có 5 giây để hoàn tác sau khi xoá." confirmLabel="Xoá"
        onConfirm={() => void remove()} onCancel={() => setDeleting(false)} />
      <Confirm open={blocker.state === 'blocked'} title="Bỏ thay đổi?" body="Bạn đã sửa thẻ nhưng chưa lưu." confirmLabel="Bỏ thay đổi" cancelLabel="Ở lại"
        onConfirm={() => blocker.proceed?.()} onCancel={() => blocker.reset?.()} />
    </div>
  );
}
