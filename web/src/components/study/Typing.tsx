import { useEffect, useState, type FormEvent } from 'react';
import { blank, isCorrect } from '../../lib/answer';
import { parseMeanings } from '../../lib/store';
import type { Card } from '../../types';
import { SpeakButton } from '../SpeakButton';

// Gõ từ shows the meaning; Nghe shows nothing and says the word.
export function Typing({ card, listen, speak, onAnswer }: { card: Card; listen: boolean; speak(text: string): void; onAnswer(correct: boolean, typed: string): void }) {
  const [value, setValue] = useState('');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (listen) speak(card.word); }, [card.id]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (value.trim()) onAnswer(isCorrect(value, card), value.trim());
  };
  return (
    <form className="card flashcard question" onSubmit={submit}>
      {listen ? (
        <span className="listen-speak" onMouseDown={(e) => e.preventDefault()}>{/* keeps the cursor in the answer box */}
          <SpeakButton label="Nghe lại" onSpeak={() => speak(card.word)} />
        </span>
      ) : (
        <>
          {parseMeanings(card.meaning_vi).map((m, i) => <p key={i} className="meaning">{m}</p>)}
          {card.source_sentence && <p>{blank(blank(card.source_sentence, card.word), card.lemma)}</p>}
        </>
      )}
      <input type="text" aria-label="Từ tiếng Anh" value={value} autoFocus autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false}
        onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && e.nativeEvent.isComposing) e.preventDefault(); }} />
      <div className="row">
        <button type="button" onClick={() => onAnswer(false, value.trim())}>Không biết</button>
        <button type="submit" className="primary">Kiểm tra</button>
      </div>
    </form>
  );
}
