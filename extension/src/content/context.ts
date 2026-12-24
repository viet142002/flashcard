import { extractSentence, countWords, shouldIgnoreTarget } from '../lib/sentence';
import type { Settings, PickedText } from '../types';

const BLOCK = 'p, li, td, th, blockquote, h1, h2, h3, h4, h5, h6, dd, dt, figcaption, article, section, div';
const asElement = (n: Node | null): Element | null => (n instanceof Element ? n : n?.parentElement ?? null);

export interface Picked { pick: PickedText; range: Range }

// document.activeElement stops at a web component's host; follow open shadow roots down to the real focused element.
function deepActiveElement(doc: Document): Element | null {
  let el = doc.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  return el;
}

// The current page selection as something the trigger understands, or null when it must be ignored.
export function readSelection(doc: Document, settings: Settings, ownHost: Node | null): Picked | null {
  const sel = doc.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const text = sel.toString().trim();
  if (!text) return null;
  const range = sel.getRangeAt(0);
  if (ownHost && (ownHost.contains(sel.anchorNode) || sel.anchorNode === ownHost)) return null;
  // The web app's reader looks words up itself (FR-36).
  if (asElement(range.commonAncestorContainer)?.closest('[data-flashcard-reader]')) return null;
  if (shouldIgnoreTarget(asElement(range.commonAncestorContainer), doc.location.hostname, settings)) return null;
  if (shouldIgnoreTarget(deepActiveElement(doc), doc.location.hostname, settings)) return null;
  const rects = range.getClientRects();
  const last = rects[rects.length - 1] ?? range.getBoundingClientRect();
  return { pick: { text, words: countWords(text), rect: { left: last.left, top: last.top, right: last.right, bottom: last.bottom } }, range };
}

export function sentenceAround(range: Range, text: string): string {
  const block = asElement(range.commonAncestorContainer)?.closest(BLOCK) ?? range.commonAncestorContainer.ownerDocument!.body;
  const before = range.cloneRange();
  before.selectNodeContents(block);
  before.setEnd(range.startContainer, range.startOffset);
  const raw = range.toString();
  const start = before.toString().length + (raw.length - raw.trimStart().length);
  return extractSentence(block.textContent ?? '', start, start + text.length);
}
