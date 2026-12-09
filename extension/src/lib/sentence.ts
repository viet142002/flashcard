import type { Settings } from '../types';

const MAX_SENTENCE = 300;
const ABBREVIATIONS = new Set(['dr', 'mr', 'mrs', 'ms', 'prof', 'sr', 'jr', 'st', 'vs', 'etc', 'e.g', 'i.e', 'no', 'fig']);

export const countWords = (text: string): number => text.split(/\s+/).filter(Boolean).length;

export function isLookupable(text: string): boolean {
  const t = text.trim();
  // Vietnamese and other non-ASCII letters mean the text is not an English word to look up.
  return t.length > 0 && t.length <= 64 && !t.includes('\n') && /[A-Za-z]/.test(t) && !/(?![A-Za-z])\p{L}/u.test(t);
}

// A sentence ends at . ! ? followed by whitespace, or at a line break; "Dr." and single initials do not end one.
function segments(block: string): [number, number][] {
  const ends: number[] = [];
  const boundary = /[.!?]+["')\]]*\s+|\n+/g;
  for (let m = boundary.exec(block); m; m = boundary.exec(block)) {
    const before = block.slice(0, m.index).match(/(\S*)$/)![1].toLowerCase();
    const isAbbreviation = m[0].startsWith('.') && (ABBREVIATIONS.has(before) || /^[a-z]$/.test(before));
    if (!isAbbreviation) ends.push(m.index + m[0].length);
  }
  const out: [number, number][] = [];
  let from = 0;
  for (const e of [...ends, block.length]) {
    if (e > from) out.push([from, e]);
    from = e;
  }
  return out;
}

export function extractSentence(block: string, start: number, end: number): string {
  const [from, to] = segments(block).find(([s, e]) => start >= s && start < e) ?? [0, block.length];
  const text = block.slice(from, to).trim();
  if (text.length <= MAX_SENTENCE) return text;
  const offset = start - from - (block.slice(from, to).length - block.slice(from, to).trimStart().length);
  const room = Math.max(0, MAX_SENTENCE - (end - start));
  const left = Math.min(Math.max(0, offset - Math.floor(room / 2)), text.length - MAX_SENTENCE);
  return text.slice(left, left + MAX_SENTENCE);
}

export function shouldIgnoreTarget(el: Element | null, host: string, settings: Settings): boolean {
  if (settings.disabledHosts.includes(host.toLowerCase())) return true;
  if (!el) return false;
  return el.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])') !== null;
}
