// FR-29: finds saved words in page text. Everything happens on the device.
import type { SavedWord } from '../types';

const TOKEN = /[\p{L}\p{M}]+(?:['’]\p{L}+)*/gu;
const VIETNAMESE = /[ăđơưĂĐƠƯ\u1EA0-\u1EF9]/; // letters no other Latin-script language in use here has
const MAX_PHRASE = 5;
const MIN_STEM = 3; // shorter stems tie unrelated words together (his, hi)

const norm = (s: string) => s.toLowerCase().replaceAll('’', "'").replace(/\s+/g, ' ').trim();
const tokens = (s: string) => [...s.matchAll(TOKEN)];

export interface Match { start: number; end: number; word: SavedWord }
export interface Matcher { single: Map<string, SavedWord>; phrases: Map<string, { key: string; length: number; word: SavedWord }[]> }

export function buildMatcher(words: SavedWord[]): Matcher {
  const single: Matcher['single'] = new Map();
  const phrases: Matcher['phrases'] = new Map();
  for (const word of words) {
    for (const key of new Set([norm(word.word), norm(word.lemma)])) {
      const parts = tokens(key);
      if (!parts.length || parts.length > MAX_PHRASE) continue;
      if (parts.length === 1) { if (!single.has(parts[0]![0])) single.set(parts[0]![0], word); continue; } // the newest card wins
      const first = parts[0]![0];
      phrases.set(first, [...(phrases.get(first) ?? []), { key, length: parts.length, word }].sort((a, b) => b.length - a.length));
    }
  }
  return { single, phrases };
}

// Same suffix rules as candidates() in api/src/lemma.ts, plus the possessive.
function stems(token: string): string[] {
  const w = token.replace(/'s$/, '');
  const out: string[] = [];
  const strip = (suffix: string, add = '') => { if (w.endsWith(suffix)) out.push(w.slice(0, -suffix.length) + add); };
  strip('ies', 'y'); strip('ied', 'y'); strip('es'); strip('s'); strip('ed'); strip('d'); strip('ing'); strip('ing', 'e');
  for (const stem of [...out]) if (/(.)\1$/.test(stem)) out.push(stem.slice(0, -1));
  return [...(w === token ? [] : [w]), ...out.filter((s) => s.length >= MIN_STEM)];
}

export function findMatches(text: string, m: Matcher): Match[] {
  if (VIETNAMESE.test(text.normalize('NFC'))) return []; // positions below still refer to the original text
  const found = tokens(text);
  const out: Match[] = [];
  for (let i = 0; i < found.length; i++) {
    const start = found[i]!.index;
    const token = norm(found[i]![0]);
    const phrase = m.phrases.get(token)?.find((p) => {
      const last = found[i + p.length - 1];
      return last && norm(text.slice(start, last.index + last[0].length)) === p.key;
    });
    if (phrase) {
      i += phrase.length - 1;
      out.push({ start, end: found[i]!.index + found[i]![0].length, word: phrase.word });
      continue;
    }
    const word = m.single.get(token) ?? stems(token).map((s) => m.single.get(s)).find(Boolean);
    if (word) out.push({ start, end: start + found[i]![0].length, word });
  }
  return out;
}
