import { useEffect, useState, type FormEvent } from 'react';
import { blank, diffChars, isCorrect, type Mark } from '../../lib/answer';
import { parseMeanings } from '../../lib/store';
import type { Card } from '../../types';
import { SpeakButton } from '../SpeakButton';

const marked = (marks: Mark[]) => marks.map((m, i) => (m.ok ? <span key={i}>{m.ch}</span> : <span key={i} className="mark-bad">{m.ch}</span>));

// Gõ từ shows the meaning; Nghe shows nothing and says the word.
export function Typing({ card, listen, verdict, speak, onAnswer }: { card: Card; listen: boolean; verdict: boolean | null; speak(text: string): void; onAnswer(correct: boolean): void }) {
  const [value, setValue] = useState('');
  const answered = verdict !== null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (listen) speak(card.word); }, [card.id]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!answered && value.trim()) onAnswer(isCorrect(value, card));
  };
  const diff = verdict === false ? diffChars(value, card.word) : null;
  return (
    <form className="card flashcard question" onSubmit={submit}>
      {!listen && parseMeanings(card.meaning_vi).map((m, i) => <p key={i} className="meaning">{m}</p>)}
      {listen && !answered && (
        <span onMouseDown={(e) => e.preventDefault()}>{/* keeps the cursor in the answer box */}
          <SpeakButton label="Nghe lại" onSpeak={() => speak(card.word)} />
        </span>
      )}
      {!listen && !answered && card.source_sentence && <p>{blank(blank(card.source_sentence, card.word), card.lemma)}</p>}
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
