import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Sentence } from '../components/Sentence';
import { SpeakButton } from '../components/SpeakButton';
import { Choice } from '../components/study/Choice';
import { Result } from '../components/study/Result';
import { Typing } from '../components/study/Typing';
import { blank, distinctMeanings, primaryMeaning, shuffle } from '../lib/answer';
import type { Db } from '../lib/db';
import { intervalLabel, schedule, type Rating } from '../lib/schedule';
import { canSpeak } from '../lib/speech';
import { isKnown, parseMeanings, parseTags, type ReviewUndo, type Store } from '../lib/store';
import { todayPlan } from '../lib/study';
import { useLive } from '../lib/useLive';
import type { Card, Mode, ReviewState } from '../types';

const RATINGS: [Rating, string][] = [[1, 'Quên'], [2, 'Khó'], [3, 'Được'], [4, 'Dễ']];

export function Review({ db, store, speak, now, mode = 'flip' }: { db: Db; store: Store; speak(text: string, rate?: number): void; now(): number; mode?: Mode }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const deck = params.get('deck');
  const tag = params.get('tag');
  const [scope, setScope] = useState('');
  const [last, setLast] = useState<{ index: number; undo: ReviewUndo } | null>(null); // the one rating that can be taken back
  const [queue, setQueue] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [card, setCard] = useState<Card | null>(null);
  const [memory, setMemory] = useState<ReviewState | null>(null);
  const [deckName, setDeckName] = useState('');
  const [flipped, setFlipped] = useState(false);
  // 'redo': the forgotten words again. 'all': nothing is due, so every card. Neither touches the schedule.
  const [practice, setPractice] = useState<false | 'redo' | 'all'>(false);
  const [verdict, setVerdict] = useState<boolean | null>(null);
  const [typed, setTyped] = useState('');
  const [pool, setPool] = useState<Card[]>([]); // where Trắc nghiệm takes its wrong answers from
  const [results, setResults] = useState<{ id: string; card: Card; rating: Rating }[]>([]);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const busy = useRef(false);
  const ratedAt = useRef(-1); // position already saved: covers the gap between saving and the next card appearing
  const [cardError, setCardError] = useState(false);
  const [cardAttempt, setCardAttempt] = useState(0);

  // The queue is fixed when the session starts; cards added or synced later wait for the next one.
  useEffect(() => {
    let alive = true;
    setError('');
    (async () => {
      const match = (c: Card) => (!deck || c.deck_id === deck) && (!tag || parseTags(c.tags).includes(tag));
      const plan = await todayPlan(db, now(), match);
      const deckName = deck ? (await db.decks.get(deck))?.name : undefined;
      if (alive) setScope([deckName && `Bộ: ${deckName}`, tag && `Tag: ${tag}`].filter(Boolean).join(', '));
      // Flip with nothing due just ends, unless the learner asked for a part of the cards.
      if (mode === 'flip' && (plan.queue.length || (!deck && !tag))) return { ids: plan.queue, all: false };
      const cards = await db.cards.filter((c) => c.deleted_at === null).toArray();
      if (alive) setPool(cards);
      const usable = cards.filter((c) => match(c) && !isKnown(c) && (mode === 'flip' || mode === 'listen' || primaryMeaning(c))).map((c) => c.id);
      const due = plan.queue.filter((x) => usable.includes(x));
      return due.length ? { ids: due, all: false } : { ids: shuffle(usable), all: true };
    })().then(
      ({ ids, all }) => { if (alive) { setPractice(all && 'all'); setQueue(ids); } },
      () => { if (alive) setError('Không đọc được dữ liệu.'); },
    );
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, attempt, deck, tag]);

  const id = queue?.[index];
  useEffect(() => {
    if (!id) return;
    let alive = true;
    setCardError(false);
    Promise.all([store.getCard(id), store.getState(id), store.listDecks()]).then(
      ([c, s, decks]) => {
        if (!alive) return;
        if (!c || c.deleted_at !== null) setIndex((i) => i + 1); // deleted meanwhile
        else { setMemory(s ?? null); setDeckName(decks.find((d) => d.id === c.deck_id)?.name ?? ''); setCard(c); }
      },
      () => { if (alive) setCardError(true); },
    );
    return () => { alive = false; };
  }, [id, index, store, cardAttempt]);

  const current = card && card.id === id ? card : null;
  // Both are this device's own choices (FR-30, FR-31).
  const prefs = useLive(async () => ({
    reverse: (await db.meta.get('reverse'))?.value === true,
    retention: (await db.meta.get('retention'))?.value as number | undefined,
  }), [db]).data;
  // Vietnamese on the front; a card with no meaning has nothing to ask with.
  const asking = mode === 'flip' && !!prefs?.reverse && !!current && primaryMeaning(current) !== '';
  const hidden = asking && !flipped; // the English word must not show or be heard yet
  const switchDirection = () => { setFlipped(false); void db.meta.put({ key: 'reverse', value: !prefs?.reverse }); };
  const advance = () => { setFlipped(false); setVerdict(null); setCard(null); setIndex((i) => i + 1); };

  // The three other modes: right is Được, wrong is Quên, saved as soon as the answer is given.
  // False when ignored (already answering), so the question does not highlight an answer that was not taken.
  function answer(correct: boolean, text = ''): boolean {
    if (busy.current || ratedAt.current === index || !current) return false;
    busy.current = true;
    setTyped(text);
    void save(current, correct);
    return true;
  }

  async function save(current: Card, correct: boolean) {
    const rating: Rating = correct ? 3 : 1;
    try {
      if (!practice && !(await store.recordReview(current.id, rating, mode))) { advance(); return; }
      ratedAt.current = index;
      if (practice !== 'redo') setResults((r) => [...r, { id: current.id, card: current, rating }]);
      setVerdict(correct);
      setError('');
    } catch {
      setError('Không lưu được kết quả, thử lại.');
    } finally {
      busy.current = false;
    }
  }

  async function rate(rating: Rating) {
    if (busy.current || ratedAt.current === index || !current || !flipped || practice) return;
    busy.current = true;
    try {
      const undo = await store.recordReview(current.id, rating);
      if (undo) { setResults((r) => [...r, { id: current.id, card: current, rating }]); setLast({ index, undo }); }
      ratedAt.current = index;
      advance();
      setError('');
    } catch {
      setError('Không lưu được kết quả, thử lại.');
    } finally {
      busy.current = false;
    }
  }

  async function undoLast() {
    if (busy.current || !last) return;
    busy.current = true;
    try {
      await store.undoReview(last.undo);
      setResults((r) => r.slice(0, -1));
      ratedAt.current = -1;
      setCard(null);
      setFlipped(true); // the answer was already seen; only the rating is being redone
      setIndex(last.index);
      setLast(null);
      setError('');
    } catch {
      setError('Không hoàn tác được, thử lại.');
    } finally {
      busy.current = false;
    }
  }
  const undoButton = last && <button className="undo" aria-keyshortcuts="z" onClick={() => void undoLast()}>Hoàn tác lần chấm</button>;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
      const target = e.target as Partial<Element> | null;
      if (target?.closest?.('input, textarea, select')) return;
      if (e.key.toLowerCase() === 'z') { void undoLast(); return; }
      if (!current) return;
      if (e.key === ' ' && mode === 'flip') {
        if (target?.closest?.('button, a')) return; // Space on a button presses that button
        e.preventDefault();
        setFlipped(true);
      } else if (e.key.toLowerCase() === 'r') {
        if (hidden) return;
        if (mode !== 'type' || verdict !== null) speak(current.word); // saying it would give the answer away
      } else if (mode === 'flip' && ['1', '2', '3', '4'].includes(e.key)) void rate(Number(e.key) as Rating);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // What each button would schedule, computed with the same function that will save it.
  const nextIn = (rating: Rating) => {
    const at = now();
    const base: ReviewState = memory ?? { card_id: current?.id ?? '', state: 0, due_at: at, last_review_at: null, stability: 0, difficulty: 0, reps: 0, lapses: 0, updated_at: 0, seq: 0 };
    return intervalLabel(schedule(base, rating, at, prefs?.retention).due_at - at);
  };

  const home = <Link className="button" to="/">Về Hôm nay</Link>;
  if (!queue) {
    return error
      ? <div role="alert" className="card"><p className="error">{error}</p><button onClick={() => setAttempt((n) => n + 1)}>Thử lại</button></div>
      : <p role="status" className="muted">Đang tải…</p>;
  }
  if (mode === 'choice' && distinctMeanings(pool) < 4) return <div className="card"><p>Cần ít nhất 4 thẻ có nghĩa khác nhau</p>{home}</div>;
  if (mode === 'listen' && !canSpeak()) return <div className="card"><p>Trình duyệt này không đọc được giọng nói.</p>{home}</div>;
  if (queue.length === 0) return <div className="card"><p>{mode === 'flip' ? 'Không có thẻ đến hạn' : 'Chưa có thẻ để luyện'}</p>{home}</div>;

  if (index >= queue.length) {
    const forgotten = results.filter((r) => r.rating === 1);
    const percent = results.length ? Math.round(((results.length - forgotten.length) / results.length) * 100) : 0;
    return (
      <div className="result">
        <h1>Kết quả phiên ôn</h1>
        <div className="score">
          {results.length
            ? <><b>{percent}%</b><p className="muted">đúng {results.length - forgotten.length} trên {results.length} thẻ</p></>
            : <p className="muted">Đã xem {queue.length} thẻ</p>}
        </div>
        {forgotten.length > 0 && (
          <>
            <h2 className="group">Từ đã quên</h2>
            <ul className="forgotten" data-testid="forgotten">
              {forgotten.map(({ id, card: c }) => {
                const sentence = c.source_sentence || c.example;
                return (
                  <li key={id} className="card">
                    <div>
                      <Link className="en" to={`/cards/${id}`}>{c.word}</Link>
                      <span>{primaryMeaning(c)}</span>
                      {sentence && <span className="en muted"><Sentence text={sentence} word={c.word} /></span>}
                    </div>
                    <SpeakButton label={`Nghe ${c.word}`} onSpeak={() => speak(c.word)} />
                  </li>
                );
              })}
            </ul>
          </>
        )}
        <div className="result-actions">
          {forgotten.length > 0 && (
            <button className="primary" onClick={() => { setLast(null); ratedAt.current = -1; setPractice('redo'); setFlipped(false); setVerdict(null); setCard(null); setQueue(forgotten.map((f) => f.id)); setIndex(0); }}>
              Ôn lại từ đã quên
            </button>
          )}
          {home}
          {undoButton}
        </div>
      </div>
    );
  }

  return (
    <div className="review">
      <div className="row">
        <button className="icon-button" aria-label="Thoát" onClick={() => navigate('/')}>✕</button>
        <progress className="grow" value={index} max={queue.length} />
        <span>{index + 1} / {queue.length}</span>
      </div>
      <p className="study-tags muted">
        {current && <span className="chip">{memory?.reps ? 'Ôn lại' : 'Thẻ mới'}</span>}
        {scope ? <span>{scope}</span> : current && <span>{deckName}</span>}
        {mode === 'flip' && <button type="button" className="direction" aria-pressed={!!prefs?.reverse} onClick={switchDirection}>Việt → Anh</button>}
      </p>
      {practice === 'redo' && <p className="muted">Luyện lại, không đổi lịch ôn.</p>}
      {practice === 'all' && <p className="muted">Luyện tập, không đổi lịch ôn</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {cardError ? (
        <div role="alert" className="card">
          <p className="error">Không đọc được thẻ.</p>
          <button onClick={() => setCardAttempt((n) => n + 1)}>Thử lại</button>
        </div>
      ) : !current ? <p role="status" className="muted">Đang tải…</p> : mode !== 'flip' ? (
        <>
          {(mode === 'type' || mode === 'listen') && verdict === null && <Typing key={index} card={current} listen={mode === 'listen'} speak={speak} onAnswer={answer} />}
          {mode === 'choice' && <Choice key={index} card={current} pool={pool} verdict={verdict} speak={speak} onAnswer={answer} />}
          {verdict !== null && <Result card={current} mode={mode} correct={verdict} typed={typed} speak={speak} onNext={advance} />}
        </>
      ) : (
        <>
          <div className={flipped ? 'card flashcard flipped' : 'card flashcard'} data-testid="flashcard" onClick={() => setFlipped(true)}>
            {hidden ? <h2>{parseMeanings(current.meaning_vi).join('; ')}</h2> : (
              <>
                <div className="word-line">
                  <h2 className="en">{current.word}</h2>
                  <SpeakButton label="Nghe" onSpeak={() => speak(current.word)} />
                </div>
                {current.ipa && <p className="muted">{current.ipa}</p>}
                {!flipped && <button type="button" className="text-button" onClick={(e) => { e.stopPropagation(); speak(current.word, 0.6); }}>Nghe chậm</button>}
              </>
            )}
            {flipped && parseMeanings(current.meaning_vi).map((m, i) => <p key={i} className="meaning">{m}</p>)}
            {current.source_sentence && (
              <div className={flipped ? 'study-block' : undefined}>
                {flipped && <p className="muted">Câu bạn đã đọc</p>}
                <p className="en">{hidden ? blank(blank(current.source_sentence, current.word), current.lemma) : <Sentence text={current.source_sentence} word={current.word} />}</p>
                {flipped && current.sentence_vi && <p className="muted">{current.sentence_vi}</p>}
              </div>
            )}
            {flipped && current.example && (
              <div className="study-block">
                <p className="muted">Ví dụ</p>
                <div className="word-line">
                  <span className="en">{current.example}</span>
                  <SpeakButton label="Nghe câu ví dụ" onSpeak={() => speak(current.example)} />
                </div>
              </div>
            )}
            {!flipped && <p className="muted tap-hint">{asking ? 'Chạm thẻ để xem từ' : 'Chạm thẻ để xem nghĩa'}</p>}
          </div>
          {undoButton}
          <div className="ratings">
            {!flipped ? <button className="primary" onClick={() => setFlipped(true)}>Hiện đáp án</button>
              : practice ? <button className="primary" onClick={advance}>Tiếp</button>
                : RATINGS.map(([value, label]) => (
                  <button key={value} className={`rate rate-${value}`} aria-label={label} aria-keyshortcuts={String(value)} onClick={() => void rate(value)}>
                    <span>{label}</span>
                    <small>{nextIn(value)}</small>
                    <kbd>{value}</kbd>
                  </button>
                ))}
          </div>
        </>
      )}
    </div>
  );
}
