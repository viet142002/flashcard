import { useEffect, useRef, useState } from 'react';
import type { AiResult, Api, LookupResult } from '../lib/api';
import type { Pick } from '../lib/selection';
import { parseMeanings, type Store } from '../lib/store';
import { SpeakButton } from './SpeakButton';

interface Props { pick: Pick; api: Api; store: Store; url: string; speak(text: string): void; onClose(): void }

export function LookupPanel(props: Props) {
  const { pick, onClose } = props;
  return (
    <aside className="card lookup" aria-label="Tra từ">
      <div className="row">
        <h2 className="grow" lang="en">{pick.kind === 'word' ? pick.text : pick.kind === 'sentence' ? 'Câu đã chọn' : 'Đoạn quá dài'}</h2>
        <button type="button" onClick={onClose}>Đóng</button>
      </div>
      {pick.kind === 'word' && <Word {...props} word={pick.text} sentence={pick.sentence} />}
      {pick.kind === 'sentence' && <Sentence api={props.api} text={pick.text} />}
      {pick.kind === 'tooLong' && <p>Chọn ngắn lại: một đoạn, tối đa 600 ký tự.</p>}
    </aside>
  );
}

function Sentence({ api, text }: { api: Api; text: string }) {
  const [state, setState] = useState<{ busy?: boolean; result?: string; error?: string }>({});
  async function translate() {
    setState({ busy: true });
    const r = await api.translate(text);
    setState(r.ok ? { result: r.data.sentence_vi }
      : { error: r.error === 'limit' ? 'Đã hết lượt AI hôm nay.' : r.error === 'offline' ? 'Mất mạng, chưa dịch được.' : 'AI chưa dịch được, thử lại.' });
  }
  return (
    <>
      <p lang="en" className="muted">{text}</p>
      {state.result ? <p>{state.result}</p> : <button className="primary" disabled={state.busy} onClick={() => void translate()}>{state.busy ? 'Đang dịch…' : 'Dịch câu'}</button>}
      {state.error && <p role="alert" className="error">{state.error}</p>}
    </>
  );
}

function Word({ api, store, url, speak, onClose, word, sentence }: Props & { word: string; sentence: string }) {
  const [found, setFound] = useState<LookupResult | null>(null);
  const [ai, setAi] = useState<AiResult | null>(null);
  const [note, setNote] = useState('Đang tra…');
  const [edited, setEdited] = useState<string | null>(null); // once the user picks or types, AI no longer changes it
  const [duplicate, setDuplicate] = useState<{ id: string; meaning_vi: string } | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const saving = useRef(false); // a double press must not make two cards

  useEffect(() => {
    let current = true;
    void (async () => {
      const r = await api.lookup(word, sentence);
      if (!current) return;
      if (!r.ok) { setNote('Không tra được từ điển, bạn vẫn có thể tự gõ nghĩa.'); return; }
      setFound(r.data);
      setNote(r.data.found ? '' : 'Từ điển chưa có từ này.');
      if (r.data.ai) setAi(r.data.ai); // already cached: costs nothing
    })();
    return () => { current = false; };
  }, [api, word, sentence]);

  // Only on a press: selecting is how one reads, and each AI answer costs a turn.
  async function askAi() {
    setAsking(true);
    const r = await api.lookupAi(word, sentence);
    setAsking(false);
    if (r.ok) setAi(r.data);
    else setNote(r.error === 'limit' ? 'Đã hết lượt AI hôm nay.' : 'AI chưa trả lời được, thử lại.');
  }

  const dictionary = found?.entries.flatMap((e) => e.meanings) ?? [];
  const choices = [...new Set([...(ai ? [ai.meaning_vi] : []), ...dictionary])];
  const value = edited ?? choices[0] ?? '';
  const lines = value.split('\n').map((m) => m.trim()).filter(Boolean);
  const lemma = found?.lemma || word;

  async function run(action: () => Promise<unknown>) {
    try { await action(); setSaved(true); setDuplicate(null); setError(''); } catch (e) { setError(e instanceof Error ? e.message : 'Không lưu được thẻ.'); }
  }
  const create = () => run(async () => {
    const decks = await store.listDecks();
    const deck = decks.find((d) => d.is_default) ?? decks[0];
    if (!deck) throw new Error('Chưa có bộ thẻ, đợi đồng bộ xong rồi thử lại.');
    await store.createCard({
      deckId: deck.id, word, lemma, meanings: lines, ipa: found?.ipa ?? '', example: found?.entries.flatMap((e) => e.examples)[0] ?? '',
      sourceSentence: sentence, sentenceVi: ai?.sentence_vi, sourceUrl: url,
      meaningSource: ai && lines.includes(ai.meaning_vi) ? 'ai' : lines.every((l) => dictionary.includes(l)) ? 'dict' : 'manual',
    });
  });
  async function save() {
    if (saving.current) return;
    saving.current = true;
    setEdited(value); // what was on screen when pressed is what gets saved
    const old = await store.findDuplicate(word, lemma);
    if (old) setDuplicate(old);
    else await create();
    saving.current = false;
  }

  return (
    <>
      <div className="row"><span className="muted grow">{found?.ipa}</span><SpeakButton label="Nghe từ" onSpeak={() => speak(word)} /></div>
      {note && <p className="muted" role="status">{note}</p>}
      {choices.length > 0 && (
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {choices.map((m) => (
            <button key={m} aria-label={m} onClick={() => setEdited(m)}>{ai?.meaning_vi === m ? `AI · ${m}` : m}</button>
          ))}
        </div>
      )}
      {!ai && !saved && <button disabled={asking} onClick={() => void askAi()}>{asking ? 'Đang hỏi AI…' : 'Hỏi AI'}</button>}
      <label>Nghĩa <textarea rows={2} value={value} onChange={(e) => setEdited(e.target.value)} /></label>
      {ai?.sentence_vi && <p className="muted">{ai.sentence_vi}</p>}
      {duplicate && <p role="alert">Đã có thẻ cho từ này: {parseMeanings(duplicate.meaning_vi).join('; ')}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      <div className="actions">
        {saved ? (
          <div className="row"><p role="status" className="grow">Đã lưu.</p><button onClick={onClose}>Xong</button></div>
        ) : duplicate ? (
          <div className="row">
            <button disabled={!lines.length} onClick={() => void create()}>Tạo thẻ mới</button>
            <button className="primary" disabled={!lines.length} onClick={() => void run(() => store.addMeanings(duplicate.id, lines))}>Thêm vào thẻ cũ</button>
          </div>
        ) : <button className="primary" disabled={!lines.length} onClick={() => void save()}>Lưu thẻ</button>}
      </div>
    </>
  );
}
