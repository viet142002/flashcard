import { useEffect, useState } from 'react';
import { choiceOptions, primaryMeaning } from '../../lib/answer';
import type { Card } from '../../types';
import { Sentence } from '../Sentence';
import { SpeakButton } from '../SpeakButton';

export function Choice({ card, pool, verdict, speak, onAnswer }: { card: Card; pool: Card[]; verdict: boolean | null; speak(text: string): void; onAnswer(correct: boolean): boolean }) {
  const [options] = useState(() => choiceOptions(card, pool)); // fixed for this question
  const [picked, setPicked] = useState('');
  const right = primaryMeaning(card);
  const answered = verdict !== null;
  const pick = (option: string | undefined) => {
    if (!answered && option !== undefined && onAnswer(option === right)) setPicked(option);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.repeat && !e.ctrlKey && !e.altKey && !e.metaKey && ['1', '2', '3', '4'].includes(e.key)) pick(options[Number(e.key) - 1]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const state = (o: string) => (!answered ? '' : o === right ? 'ok' : o === picked ? 'bad' : '');
  return (
    <>
      <div className="card flashcard question">
        <div className="word-line">
          <h2>{card.word}</h2>
          <SpeakButton label="Nghe" onSpeak={() => speak(card.word)} />
        </div>
        {card.ipa && <p className="muted">{card.ipa}</p>}
        {card.source_sentence && <p className="en"><Sentence text={card.source_sentence} word={card.word} /></p>}
      </div>
      <div className="options">
        {options.map((o, i) => (
          <button key={o} className={state(o) && `option-${state(o)}`} disabled={answered} aria-keyshortcuts={String(i + 1)} onClick={() => pick(o)}>
            {o}{state(o) === 'ok' ? ' ✓' : state(o) === 'bad' ? ' ✗' : ''}
          </button>
        ))}
      </div>
    </>
  );
}
