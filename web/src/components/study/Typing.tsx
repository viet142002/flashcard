import { useState, type FormEvent } from 'react';
import { blank, diffChars, isCorrect, type Mark } from '../../lib/answer';
import { parseMeanings } from '../../lib/store';
import type { Card } from '../../types';

const marked = (marks: Mark[]) => marks.map((m, i) => (m.ok ? <span key={i}>{m.ch}</span> : <span key={i} className="mark-bad">{m.ch}</span>));

export function Typing({ card, verdict, onAnswer }: { card: Card; verdict: boolean | null; onAnswer(correct: boolean): void }) {
  const [value, setValue] = useState('');
  const answered = verdict !== null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!answered && value.trim()) onAnswer(isCorrect(value, card));
  };
  const diff = verdict === false ? diffChars(value, card.word) : null;
  return (
    <form className="card flashcard question" onSubmit={submit}>
      {parseMeanings(card.meaning_vi).map((m, i) => <p key={i} className="meaning">{m}</p>)}
      {!answered && card.source_sentence && <p>{blank(blank(card.source_sentence, card.word), card.lemma)}</p>}
      <input type="text" aria-label="Từ tiếng Anh" value={value} disabled={answered} autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
        onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault(); }} />
      {!answered && (
        <div className="row">
          <button type="button" onClick={() => onAnswer(false)}>Không biết</button>
          <button type="submit" className="primary">Kiểm tra</button>
        </div>
      )}
      {diff && (
        <p data-testid="diff" className="diff">
          {value && <>Bạn gõ: <b>{marked(diff.typed)}</b><br /></>}
          Đúng là: <b>{marked(diff.target)}</b>
        </p>
      )}
    </form>
  );
}
