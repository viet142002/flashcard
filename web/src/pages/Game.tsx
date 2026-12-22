import { useEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import { Link } from 'react-router';
import { SpeakButton } from '../components/SpeakButton';
import { State } from '../components/State';
import { primaryMeaning } from '../lib/answer';
import { readBest, saveBest } from '../lib/gamebest';
import { drawScene } from '../lib/gamedraw';
import { createSound, soundsFor, type GameSound } from '../lib/gamesound';
import { applyEvent, newScene, shipAt, stepScene, tierOf, toPixels, ENEMY_ABOVE, groundOf, scaleOf, type Scene } from '../lib/gamescene';
import { newGame, playable, press, takeEvents, target, tick, LIVES, LEVELS, type Game as GameState, type GameMode, type Level } from '../lib/typegame';
import type { Db } from '../lib/db';
import { parseMeanings } from '../lib/store';
import { useLive } from '../lib/useLive';
import type { Card } from '../types';

type Phase = 'idle' | 'playing' | 'paused' | 'ending'; // ending: the ship is exploding

const END_SECONDS = 0.9;
const defaultSound = createSound();
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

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
export function TypeGame({ db, speak, sound = defaultSound }: { db: Db; speak(text: string): void; sound?: GameSound }) {
  const [soundOn, setSoundOn] = useState(() => sound.on());
  const { data, error, loading, retry } = useLive(async () => playable(await db.cards.filter((c) => c.deleted_at === null).toArray()), [db]);
  const game = useRef<GameState>(newGame());
  const input = useRef<HTMLInputElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene>(newScene(false));
  const endLeft = useRef<number | null>(null);
  const note = useRef(''); // what the screen reader hears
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

  // The picture keeps moving for a moment after the last life, so the loop depends on this, not on the phase.
  const running = phase === 'playing' || phase === 'ending';
  useEffect(() => {
    if (!running) return;
    let last = performance.now();
    let raf = requestAnimationFrame(function loop(t) {
      const dt = Math.min((t - last) / 1000, 0.1);
      last = t;
      const now = game.current;
      const view = canvas.current;
      const size = { w: view?.clientWidth ?? 0, h: view?.clientHeight ?? 0 };
      if (!now.over) tick(now, dt, poolRef.current);
      for (const e of takeEvents(now)) {
        applyEvent(scene.current, e, size);
        soundsFor(e).forEach((name) => sound.play(name));
        if (e.type === 'kill') note.current = `Đã bắn ${e.card.word}`;
        if (e.type === 'crash') note.current = `Rơi mất ${e.card.word}`;
      }
      const lock = target(now);
      let aim = null;
      if (lock) {
        const to = toPixels(lock, size);
        const ship = shipAt(size);
        aim = { x: to.x - ship.x, y: to.y - ENEMY_ABOVE * scaleOf(size) - ship.y };
      }
      stepScene(scene.current, dt, aim);
      if (view) drawScene(view, scene.current, now);
      if (now.over) {
        if (endLeft.current === null) { endLeft.current = END_SECONDS; saveRecord(); setPhase('ending'); }
        else if ((endLeft.current -= dt) <= 0) { setPhase('idle'); return; }
      }
      frame((n) => n + 1);
      raf = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(raf);
  }, [running]);

  // Before the first round the ship already waits under the sky. Redrawn when the field changes size.
  const waiting = phase === 'idle' && !g.over;
  const ready = !!data?.length;
  useEffect(() => {
    const view = canvas.current;
    if (!waiting || !view) return;
    const draw = () => drawScene(view, newScene(true), { falling: [], mode: 'word', lives: LIVES });
    draw();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(draw);
    watch.observe(view);
    return () => watch.disconnect();
  }, [waiting, ready]);

  const start = (mode: GameMode, cards: Card[] | null = null) => {
    game.current = newGame(mode, level);
    scene.current = newScene(calm());
    endLeft.current = null;
    note.current = '';
    setOnly(cards);
    setRecord(null);
    setPhase('playing');
    setTimeout(() => input.current?.focus());
  };
  const pick = (l: Level) => { setLevel(l); localStorage.setItem('game.level', l); };
  const resume = () => { setPhase('playing'); input.current?.focus(); };
  const hud = useRef<HTMLDivElement>(null);
  // Moving between the input and the score bar is not leaving the round: the sound button works from the keyboard too.
  const onLeave = (e: FocusEvent) => {
    const next = e.relatedTarget as Node | null;
    if (next !== input.current && !hud.current?.contains(next)) setPhase((p) => (p === 'playing' ? 'paused' : p));
  };

  // Typing goes through a real input so phones can raise their keyboard too.
  const onType = (value: string) => {
    if (phase === 'playing') for (const ch of value) press(game.current, ch);
    if (input.current) input.current.value = '';
  };

  const missed = [...new Map(g.missed.map((c) => [c.id, c])).values()];
  const latest = g.killed[0];
  const lock = target(g);
  const ground = groundOf({ w: canvas.current?.clientWidth ?? 0, h: 0 });
  const records = { word: readBest('word', level), meaning: readBest('meaning', level) };
  const fieldClick = () => (phase === 'playing' ? input.current?.focus() : undefined);

  return (
    <>
      <h1>Gõ chữ</h1>
      <State loading={loading} error={error} onRetry={retry} empty={data?.length === 0}
        emptyView={<div className="card"><p>Chưa có thẻ nào để chơi.</p><p className="muted"><Link to="/cards">Thêm thẻ</Link> rồi quay lại.</p></div>}>
        <div className="game-layout">
          <div className="game-main">
            <div ref={hud} className="game-hud" onBlur={onLeave}>
              <span>Điểm {g.score}</span>
              <span className="game-lives" role="img" aria-label={`Còn ${g.lives} mạng`}>{Array.from({ length: LIVES }, (_, i) => <i key={i} className={i < g.lives ? 'on' : ''} />)}</span>
              <span key={tierOf(g.combo)} className={tierOf(g.combo) ? 'game-combo' : ''}>Chuỗi {g.combo}</span>
              {/* preventDefault keeps the focus in the input, or the round would pause */}
              <button className="game-sound" aria-pressed={soundOn} onMouseDown={(e) => e.preventDefault()} onClick={() => { sound.setOn(!soundOn); setSoundOn(!soundOn); if (phase === 'playing') input.current?.focus(); }}>Âm thanh</button>
              {phase === 'playing' && <button onClick={() => setPhase('paused')}>Tạm dừng</button>}
            </div>
            <div className="game-field" onClick={fieldClick}>
              <canvas ref={canvas} className="game-canvas" aria-hidden="true" />
              {g.misses > 0 && <div key={g.misses} className="game-flash" />}
              {g.falling.map((f) => {
                const typed = lock?.id === f.id ? g.buffer.length : 0;
                return (
                  <span key={f.id} className={`game-fall${lock?.id === f.id ? ' locked' : ''}`} style={{ left: `${f.x * 100}%`, top: `calc((100% - ${ground}px) * ${f.y})` }}>
                    {g.mode === 'word' ? <><b>{f.label.slice(0, typed)}</b>{f.label.slice(typed)}</> : f.label}
                  </span>
                );
              })}
              <div className="game-buffer" aria-hidden="true">{g.buffer && <span>{g.buffer}</span>}</div>
              <input ref={input} className="game-input" aria-label="Gõ từ vào đây" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
                onChange={(e) => { if (!(e.nativeEvent as InputEvent).isComposing) onType(e.target.value); }}
                onBlur={onLeave}
                onKeyDown={(e) => { if (e.key === 'Escape') setPhase((p) => (p === 'playing' ? 'paused' : p)); }} />
              {phase === 'paused' && (
                <div className="game-overlay"><p>Đã tạm dừng.</p><button className="primary" onClick={resume} autoFocus>Tiếp tục</button></div>
              )}
              {phase === 'idle' && (
                <div className={g.over ? 'game-overlay' : 'game-overlay game-start'}>
                  {g.over && <p>Hết mạng. {g.score} điểm, chuỗi dài nhất {g.best}, bắn {g.kills} từ.</p>}
                  {g.over && record && record.best > 0 && <p><strong>{record.fresh ? 'Kỷ lục mới!' : `Kỷ lục: ${record.best}`}</strong></p>}
                  <Missed cards={missed} onPractice={() => start(g.mode, missed)} />
                  <div className="row game-levels" role="radiogroup" aria-label="Tốc độ">
                    {LEVELS.map(([l, label]) => <button key={l} role="radio" aria-checked={level === l} className={level === l ? 'primary' : ''} onClick={() => pick(l)}>{label}</button>)}
                  </div>
                  {!g.over && (records.word > 0 || records.meaning > 0) && <p className="game-records">Kỷ lục mức {LEVELS.find(([l]) => l === level)![1]}: từ hiện sẵn {records.word}, theo nghĩa {records.meaning}</p>}
                  <div className="row">
                    <button className="primary" onClick={() => start('word')} autoFocus>{g.over ? 'Chơi lại: gõ từ hiện sẵn' : 'Gõ từ hiện sẵn'}</button>
                    <button onClick={() => start('meaning')} disabled={playable(data ?? [], 'meaning').length === 0}>Gõ từ theo nghĩa</button>
                  </div>
                  <p className="muted">Từ rơi xuống: gõ hết từ để bắn. Theo nghĩa: nghĩa tiếng Việt rơi, bạn gõ từ tiếng Anh. Không đổi lịch ôn.</p>
                </div>
              )}
            </div>
            <p className="game-announce" role="status">{phase === 'idle' && g.over ? 'Hết mạng.' : note.current}</p>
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
