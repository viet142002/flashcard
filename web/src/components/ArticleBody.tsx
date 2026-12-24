import { createElement, type ReactNode } from 'react';
import { buildMatcher, findMatches, type Matcher } from '../../../extension/src/lib/match';
import { textOf, type Node } from '../lib/article';
import { SpeakButton } from './SpeakButton';

export interface SavedWord { id: string; word: string; lemma: string; meaning: string }

// Saved words underlined (FR-29 does the same on other pages).
function marked(text: string, matcher: Matcher): ReactNode {
  const out: ReactNode[] = [];
  let at = 0;
  for (const m of findMatches(text, matcher)) {
    out.push(text.slice(at, m.start), <mark key={m.start} title={m.word.meaning}>{text.slice(m.start, m.end)}</mark>);
    at = m.end;
  }
  if (!out.length) return text;
  out.push(text.slice(at));
  return out;
}

export function ArticleBody({ nodes, words, speak }: { nodes: Node[]; words: SavedWord[]; speak(text: string): void }) {
  const matcher = buildMatcher(words);
  const render = (n: Node, key: number): ReactNode => {
    if (typeof n === 'string') return <span key={key}>{marked(n, matcher)}</span>;
    if (n.tag === 'br') return <br key={key} />;
    const children = n.children.map(render);
    if (n.tag === 'a') return <a key={key} href={n.href} target="_blank" rel="noopener noreferrer">{children}</a>;
    // The figure itself is not shown, so its caption must not read as part of the article.
    if (n.tag === 'figcaption') return <p key={key} className="caption">{children}</p>;
    if (n.tag !== 'p' || !textOf(n).trim()) return createElement(n.tag, { key }, children);
    // At the end of the paragraph, so it takes no column of its own on a phone.
    return <p key={key}>{children} <SpeakButton label="Đọc to đoạn này" onSpeak={() => speak(textOf(n).trim())} /></p>;
  };
  // data-flashcard-reader tells the extension to leave this text to the app.
  return <div className="article-body" data-flashcard-reader lang="en">{nodes.map(render)}</div>;
}
