import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { SpeakButton } from '../components/SpeakButton';
import { Choice } from '../components/study/Choice';
import { Typing } from '../components/study/Typing';
import { blank, distinctMeanings, primaryMeaning, shuffle } from '../lib/answer';
import type { Db } from '../lib/db';
import { intervalLabel, schedule, type Rating } from '../lib/schedule';
import { canSpeak } from '../lib/speech';
import { parseMeanings, type Store } from '../lib/store';
import { todayPlan } from '../lib/study';
import type { Card, Mode, ReviewState } from '../types';

const RATINGS: [Rating, string][] = [[1, 'Quên'], [2, 'Khó'], [3, 'Được'], [4, 'Dễ']];

export function Review({ db, store, speak, now, mode = 'flip' }: { db: Db; store: Store; speak(text: string): void; now(): number; mode?: Mode }) {
  const navigate = useNavigate();
  const [queue, setQueue] = useState<string[] | null>(null);
  const [index, setIndex] = useState(0);
  const [card, setCard] = useState<Card | null>(null);
  const [memory, setMemory] = useState<ReviewState | null>(null);
  const [flipped, setFlipped] = useState(false);
  // 'redo': the forgotten words again. 'all': nothing is due, so every card. Neither touches the schedule.
  const [practice, setPractice] = useState<false | 'redo' | 'all'>(false);
  const [verdict, setVerdict] = useState<boolean | null>(null);
  const [pool, setPool] = useState<Card[]>([]); // where Trắc nghiệm takes its wrong answers from
  const [results, setResults] = useState<{ id: string; word: string; rating: Rating }[]>([]);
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
      const plan = await todayPlan(db, now());
      if (mode === 'flip') return { ids: plan.queue, all: false };
      const cards = await db.cards.filter((c) => c.deleted_at === null).toArray();
      if (alive) setPool(cards);
      const usable = cards.filter((c) => mode === 'listen' || primaryMeaning(c)).map((c) => c.id);
      const due = plan.queue.filter((x) => usable.includes(x));
      return due.length ? { ids: due, all: false } : { ids: shuffle(usable), all: true };
    })().then(
      ({ ids, all }) => { if (alive) { setPractice(all && 'all'); setQueue(ids); } },
      () => { if (alive) setError('Không đọc được dữ liệu.'); },
    );
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, attempt]);

  const id = queue?.[index];
  useEffect(() => {
    if (!id) return;
    let alive = true;
    setCardError(false);
    Promise.all([store.getCard(id), store.getState(id)]).then(
      ([c, s]) => {
        if (!alive) return;
        if (!c || c.deleted_at !== null) setIndex((i) => i + 1); // deleted meanwhile
        else { setMemory(s ?? null); setCard(c); }
      },
      () => { if (alive) setCardError(true); },
    );
    return () => { alive = false; };
  }, [id, index, store, cardAttempt]);

  const current = card && card.id === id ? card : null;
  const advance = () => { setFlipped(false); setVerdict(null); setCard(null); setIndex((i) => i + 1); };

  // The three other modes: right is Được, wrong is Quên, saved as soon as the answer is given.
  // False when ignored (already answering), so the question does not highlight an answer that was not taken.
  function answer(correct: boolean): boolean {
    if (busy.current || ratedAt.current === index || !current) return false;
    busy.current = true;
    void save(current, correct);
    return true;
  }

  async function save(current: Card, correct: boolean) {
    const rating: Rating = correct ? 3 : 1;
    try {
      if (!practice && !(await store.recordReview(current.id, rating, mode))) { advance(); return; }
      ratedAt.current = index;
      if (practice !== 'redo') setResults((r) => [...r, { id: current.id, word: current.word, rating }]);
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
      if (await store.recordReview(current.id, rating)) setResults((r) => [...r, { id: current.id, word: current.word, rating }]);
      ratedAt.current = index;
      advance();
      setError('');
    } catch {
      setError('Không lưu được kết quả, thử lại.');
    } finally {
      busy.current = false;
    }
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || !current) return;
      const target = e.target as Partial<Element> | null;
      if (target?.closest?.('input, textarea, select')) return;
      if (e.key === ' ' && mode === 'flip') {
        if (target?.closest?.('button, a')) return; // Space on a button presses that button
        e.preventDefault();
        setFlipped(true);
      } else if (e.key.toLowerCase() === 'r') {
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
    return intervalLabel(schedule(base, rating, at).due_at - at);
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
      <div className="card" style={{ textAlign: 'center' }}>
        <h1>Kết quả phiên ôn</h1>
        <p>Đã ôn {results.length} thẻ, đúng {percent}%</p>
        {forgotten.length > 0 && (
          <>
            <p className="muted">Từ đã quên:</p>
            <ul style={{ listStyle: 'none', padding: 0 }}>{forgotten.map((f) => <li key={f.id}>{f.word}</li>)}</ul>
          </>
        )}
        <div className="row" style={{ justifyContent: 'center' }}>
          {forgotten.length > 0 && (
            <button onClick={() => { ratedAt.current = -1; setPractice('redo'); setFlipped(false); setVerdict(null); setCard(null); setQueue(forgotten.map((f) => f.id)); setIndex(0); }}>
              Ôn lại từ đã quên
            </button>
          )}
          {home}
        </div>
      </div>
    );
  }

  return (
    <div className="review">
      <div className="row">
        <button aria-label="Thoát" onClick={() => navigate('/')}>✕</button>
        <progress className="grow" value={index} max={queue.length} />
        <span>{index + 1} / {queue.length}</span>
      </div>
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
          {(mode === 'type' || mode === 'listen') && <Typing key={index} card={current} listen={mode === 'listen'} verdict={verdict} speak={speak} onAnswer={answer} />}
          {mode === 'choice' && <Choice key={index} card={current} pool={pool} verdict={verdict} speak={speak} onAnswer={answer} />}
          {verdict !== null && (
            <>
              <p role="status" className={verdict ? 'verdict verdict-ok' : 'verdict verdict-bad'}>{verdict ? '✓ Đúng' : '✗ Sai'}</p>
              <div className="card answer-card">
                {mode !== 'choice' && (
                  <>
                    <div className="word-line">
                      <h2>{current.word}</h2>
                      <SpeakButton label="Nghe" onSpeak={() => speak(current.word)} />
                    </div>
                    {current.ipa && <p className="muted">{current.ipa}</p>}
                  </>
                )}
                {mode !== 'type' && parseMeanings(current.meaning_vi).map((m, i) => <p key={i} className="meaning">{m}</p>)}
                {current.source_sentence && <p>{current.source_sentence}</p>}
                {current.sentence_vi && <p className="muted">{current.sentence_vi}</p>}
              </div>
              <button className="primary" autoFocus onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={advance}>Tiếp</button>
            </>
          )}
        </>
      ) : (
        <>
          <div className="card flashcard" data-testid="flashcard" onClick={() => setFlipped(true)}>
            <div className="word-line">
              <h2>{current.word}</h2>
              <SpeakButton label="Nghe" onSpeak={() => speak(current.word)} />
            </div>
            {current.ipa && <p className="muted">{current.ipa}</p>}
            {current.source_sentence && <p>{flipped ? current.source_sentence : blank(current.source_sentence, current.word)}</p>}
            {flipped && (
              <div className="answer">
                {current.sentence_vi && <p className="muted">{current.sentence_vi}</p>}
                {parseMeanings(current.meaning_vi).map((m, i) => <p key={i} className="meaning">{m}</p>)}
                {current.example && (
                  <div className="word-line muted">
                    <span>{current.example}</span>
                    <SpeakButton label="Nghe câu ví dụ" onSpeak={() => speak(current.example)} />
                  </div>
                )}
              </div>
            )}
          </div>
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
