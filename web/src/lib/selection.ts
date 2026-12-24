// FR-36: what a selection in the reader asks for. Sentence cutting is the extension's, so both cut alike.
import { sentenceAround } from '../../../extension/src/content/context';
import { isLookupable } from '../../../extension/src/lib/sentence';

const MAX_SENTENCE = 600; // what POST /translate accepts
const BLOCK = 'p, li, h2, h3, blockquote, figcaption';

export type Pick = { kind: 'word'; text: string; sentence: string } | { kind: 'sentence'; text: string } | { kind: 'tooLong' };

const blockOf = (n: Node) => (n instanceof Element ? n : n.parentElement)?.closest(BLOCK) ?? null;

export function pickFrom(sel: Selection, root: Element): Pick | null {
  if (sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0).cloneRange();
  if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return null;
  // A triple click ends at the start of the next block: nothing past the first block is really selected.
  const block = blockOf(range.startContainer);
  if (block && !block.contains(range.endContainer)) {
    const tail = range.cloneRange();
    tail.setStartAfter(block);
    if (!tail.toString().trim()) range.setEnd(block, block.childNodes.length);
  }
  const text = range.toString().replace(/\s+/g, ' ').trim(); // a line break in the feed's source shows as a space
  if (!text) return null;
  if (text.length > MAX_SENTENCE || blockOf(range.startContainer) !== blockOf(range.endContainer)) return { kind: 'tooLong' };
  if (isLookupable(text)) return { kind: 'word', text, sentence: sentenceAround(range, text) };
  // Accented words (Beyoncé) are not in the dictionary's alphabet; they can still be translated.
  return text.length > 64 || /[A-Za-z]/.test(text) ? { kind: 'sentence', text } : null;
}
