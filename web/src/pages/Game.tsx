import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { SpeakButton } from '../components/SpeakButton';
import { State } from '../components/State';
import { primaryMeaning } from '../lib/answer';
import { readBest, saveBest } from '../lib/gamebest';
import { newGame, playable, press, target, tick, LIVES, LEVELS, type Game as GameState, type GameMode, type Level } from '../lib/typegame';
import type { Db } from '../lib/db';
import { parseMeanings } from '../lib/store';
import { useLive } from '../lib/useLive';
import type { Card } from '../types';

type Phase = 'idle' | 'playing' | 'paused';

function Detail({ card, speak }: { card: Card; speak(text: string): void }) {
  const sentence = card.example || card.source_sentence;
  return (
    <div className="card game-detail">
      <p className="game-word">{card.word} <SpeakButton label="Nghe phát âm" onSpeak={() => speak(card.word)} /></p>
      {card.ipa && <p className="muted">{card.ipa}</p>}
      {parseMeanings(card.meaning_vi).map((m, i) => <p key={i} className="meaning">{m}</p>)}
      {sentence && <p className="muted">{sentence}</p>}
      {card.sentence_vi && <p className="muted">{card.sentence_vi}</p>}
    </div>
  );
}

function Missed({ cards, onPractice }: { cards: Card[]; onPractice(): void }) {
  if (cards.length === 0) return null;
  return (
    <div className="game-missed">
      <p><strong>Từ bị rơi ({cards.length})</strong></p>
      <ul>{cards.map((c) => <li key={c.id}><Link to={`/cards/${c.id}`}>{c.word}</Link> <span className="muted">{primaryMeaning(c)}</span></li>)}</ul>
      <button onClick={onPractice}>Luyện lại các từ này</button>
    </div>
  );
}

// FR-20: falling words typed away from the user's own cards; the sidebar explains each word just shot.
export function TypeGame({ db, speak }: { db: Db; speak(text: string): void }) {
  const { data, error, loading, retry } = useLive(async () => playable(await db.cards.filter((c) => c.deleted_at === null).toArray()), [db]);
  const game = useRef<GameState>(newGame());
  const input = useRef<HTMLInputElement>(null);
  const [only, setOnly] = useState<Card[] | null>(null); // "practice the missed words" round
  const [record, setRecord] = useState<{ fresh: boolean; best: number } | null>(null); // null: nothing to show
  const [level, setLevel] = useState<Level>(() => { const v = localStorage.getItem('game.level'); return v === 'easy' || v === 'hard' ? v : 'medium'; });
  const [phase, setPhase] = useState<Phase>('idle');
  const [, frame] = useState(0);

  const g = game.current;
  const pool = useMemo(() => (only ? playable(only, g.mode) : playable(data ?? [], g.mode)), [only, data, g.mode, phase]);
  const poolRef = useRef<Card[]>([]);
  poolRef.current = pool;

  // A practice round is over chosen words, so it does not count.
  const saveRecord = () => {
    if (only) return;
    const { mode, level: speed, score } = game.current;
    const fresh = saveBest(mode, speed, score);
    setRecord({ fresh, best: readBest(mode, speed) });
  };

  useEffect(() => {
    if (phase !== 'playing') return;
    let last = performance.now();
    let raf = requestAnimationFrame(function loop(t) {
      tick(game.current, Math.min((t - last) / 1000, 0.1), poolRef.current);
      last = t;
      frame((n) => n + 1);
      if (game.current.over) { saveRecord(); setPhase('idle'); } else raf = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  const start = (mode: GameMode, cards: Card[] | null = null) => {
    game.current = newGame(mode, level);
    setOnly(cards);
    setRecord(null);
    setPhase('playing');
    setTimeout(() => input.current?.focus());
  };
  const pick = (l: Level) => { setLevel(l); localStorage.setItem('game.level', l); };
  const resume = () => { setPhase('playing'); input.current?.focus(); };

  // Typing goes through a real input so phones can raise their keyboard too.
  const onType = (value: string) => {
    if (phase === 'playing') for (const ch of value) press(game.current, ch);
    if (input.current) input.current.value = '';
  };

  const missed = [...new Map(g.missed.map((c) => [c.id, c])).values()];
  const latest = g.killed[0];
  const lock = target(g);
  const fieldClick = () => (phase === 'playing' ? input.current?.focus() : undefined);

  return (
    <>
      <h1>Gõ chữ</h1>
      <State loading={loading} error={error} onRetry={retry} empty={data?.length === 0}
        emptyView={<div className="card"><p>Chưa có thẻ nào để chơi.</p><p className="muted"><Link to="/cards">Thêm thẻ</Link> rồi quay lại.</p></div>}>
        <div className="game-layout">
          <div className="game-main">
            <div className="game-hud">
              <span>Điểm {g.score}</span>
              <span className="game-lives" role="img" aria-label={`Còn ${g.lives} mạng`}>{Array.from({ length: LIVES }, (_, i) => <i key={i} className={i < g.lives ? 'on' : ''} />)}</span>
              <span>Chuỗi {g.combo}</span>
              {phase === 'playing' && <button onClick={() => setPhase('paused')}>Tạm dừng</button>}
            </div>
            <div className="game-field" onClick={fieldClick}>
              {g.misses > 0 && <div key={g.misses} className="game-flash" />}
              {g.falling.map((f) => {
                const typed = lock?.id === f.id ? g.buffer.length : 0;
                return (
                  <span key={f.id} className={`game-fall${lock?.id === f.id ? ' locked' : ''}`} style={{ left: `${f.x * 100}%`, top: `${f.y * 100}%` }}>
                    {g.mode === 'word' ? <><b>{f.label.slice(0, typed)}</b>{f.label.slice(typed)}</> : f.label}
                  </span>
                );
              })}
              <div className="game-buffer" aria-hidden="true">{g.buffer}</div>
              <input ref={input} className="game-input" aria-label="Gõ từ vào đây" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
                onChange={(e) => { if (!(e.nativeEvent as InputEvent).isComposing) onType(e.target.value); }}
                onBlur={() => setPhase((p) => (p === 'playing' ? 'paused' : p))}
                onKeyDown={(e) => { if (e.key === 'Escape') setPhase('paused'); }} />
              {phase === 'paused' && (
                <div className="game-overlay"><p>Đã tạm dừng.</p><button className="primary" onClick={resume} autoFocus>Tiếp tục</button></div>
              )}
              {phase === 'idle' && (
                <div className="game-overlay">
                  {g.over && <p>Hết mạng. {g.score} điểm, chuỗi dài nhất {g.best}, bắn {g.kills} từ.</p>}
                  {g.over && record && record.best > 0 && <p><strong>{record.fresh ? 'Kỷ lục mới!' : `Kỷ lục: ${record.best}`}</strong></p>}
                  <Missed cards={missed} onPractice={() => start(g.mode, missed)} />
                  <div className="row game-levels" role="radiogroup" aria-label="Tốc độ">
                    {LEVELS.map(([l, label]) => <button key={l} role="radio" aria-checked={level === l} className={level === l ? 'primary' : ''} onClick={() => pick(l)}>{label}</button>)}
                  </div>
                  <div className="row">
                    <button className="primary" onClick={() => start('word')} autoFocus>{g.over ? 'Chơi lại: gõ từ hiện sẵn' : 'Gõ từ hiện sẵn'}</button>
                    <button onClick={() => start('meaning')} disabled={playable(data ?? [], 'meaning').length === 0}>Gõ từ theo nghĩa</button>
                  </div>
                  <p className="muted">Từ rơi xuống: gõ hết từ để bắn. Theo nghĩa: nghĩa tiếng Việt rơi, bạn gõ từ tiếng Anh. Không đổi lịch ôn.</p>
                </div>
              )}
            </div>
            <p className="game-announce" role="status">{phase === 'idle' && g.over ? 'Hết mạng.' : latest ? `Đã bắn ${latest.word}` : ''}</p>
          </div>
          <aside className="game-side" aria-label="Từ vừa gõ">
            {latest ? <Detail key={g.kills} card={latest} speak={speak} /> : <p className="muted">Gõ xong một từ, nghĩa và ví dụ sẽ hiện ở đây.</p>}
            {g.killed.length > 1 && (
              <ul className="muted game-history">{g.killed.slice(1, 11).map((c, i) => <li key={`${c.id}-${i}`}><Link to={`/cards/${c.id}`}>{c.word}</Link></li>)}</ul>
            )}
          </aside>
        </div>
      </State>
    </>
  );
}
