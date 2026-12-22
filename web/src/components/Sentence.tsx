import { splitWord } from '../lib/answer';

// A sentence with the learner's word marked in it; `gap` hides the word instead.
export function Sentence({ text, word, gap }: { text: string; word: string; gap?: boolean }) {
  return <>{splitWord(text, word).map((p, i) => (p.hit ? <mark key={i} className={gap ? 'gap' : undefined}>{gap ? '___' : p.text}</mark> : p.text))}</>;
}
