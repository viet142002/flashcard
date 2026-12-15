import { diffChars, type Mark } from '../../lib/answer';
import { parseMeanings } from '../../lib/store';
import type { Card, Mode } from '../../types';
import { SpeakButton } from '../SpeakButton';

const marked = (marks: Mark[]) => marks.map((m, i) => (m.ok ? <span key={i}>{m.ch}</span> : <span key={i} className="mark-bad">{m.ch}</span>));

// What was right, in one card. Trắc nghiệm already shows the word and the meaning above, so it only adds the sentence.
export function Result({ card, mode, correct, typed, speak, onNext }: { card: Card; mode: Mode; correct: boolean; typed: string; speak(text: string): void; onNext(): void }) {
  const full = mode !== 'choice';
  const diff = full && !correct ? diffChars(typed, card.word) : null;
  // The correct word keeps its own capitals; only the "missed" flags come from the comparison.
  const word = diff ? marked([...card.word].map((ch, i) => ({ ch, ok: diff.target[i]?.ok ?? true }))) : card.word;
  return (
    <>
      <div className="card answer-card" data-testid="result">
        <p role="status" className={correct ? 'verdict verdict-ok' : 'verdict verdict-bad'}>{correct ? '✓ Đúng' : '✗ Sai'}</p>
        {full && (
          <>
            <div className="word-line">
              <h2 aria-label={card.word}>{word}</h2>
              <SpeakButton label="Nghe" onSpeak={() => speak(card.word)} />
            </div>
            {card.ipa && <p className="muted">{card.ipa}</p>}
            {diff && typed && <p className="diff" data-testid="diff">Bạn gõ: <b>{marked(diff.typed)}</b></p>}
            {parseMeanings(card.meaning_vi).map((m, i) => <p key={i} className="meaning">{m}</p>)}
          </>
        )}
        {card.source_sentence && <p>{card.source_sentence}</p>}
        {card.sentence_vi && <p className="muted">{card.sentence_vi}</p>}
      </div>
      <button className="primary" autoFocus onKeyDown={(e) => { if (e.repeat) e.preventDefault(); }} onClick={onNext}>Tiếp</button>
    </>
  );
}
