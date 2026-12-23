import type { Card } from '../types';
import { parseMeanings } from './store';

const normalize = (s: string) => s.normalize('NFC').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

export const hasAccent = (s: string): boolean => /[\p{M}đ]/iu.test(s.normalize('NFD'));
// "Kiên cường" → "kien cuong", for searching without typing accents.
export const fold = (s: string): string => normalize(s).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');

export function isCorrect(typed: string, card: { word: string; lemma: string }): boolean {
  const t = normalize(typed);
  return t !== '' && (t === normalize(card.word) || t === normalize(card.lemma));
}

export interface Mark { ch: string; ok: boolean }

// Characters on the longest common subsequence are right; one missing letter does not redden everything after it.
export function diffChars(typed: string, target: string): { typed: Mark[]; target: Mark[] } {
  const a = [...normalize(typed)];
  const b = [...normalize(target)];
  const len = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) len[i]![j] = a[i] === b[j] ? len[i + 1]![j + 1]! + 1 : Math.max(len[i + 1]![j]!, len[i]![j + 1]!);
  }
  const marks = { typed: a.map((ch) => ({ ch, ok: false })), target: b.map((ch) => ({ ch, ok: false })) };
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { marks.typed[i++]!.ok = true; marks.target[j++]!.ok = true; }
    else if (len[i + 1]![j]! >= len[i]![j + 1]!) i++;
    else j++;
  }
  return marks;
}

// Cuts a sentence around the word: whole words only, so "in" does not eat "Spain".
export function splitWord(sentence: string, word: string): { text: string; hit: boolean }[] {
  if (!word) return [{ text: sentence, hit: false }];
  const literal = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // The capture group puts the matches at the odd positions.
  return sentence.split(new RegExp(`(?<![A-Za-z])(${literal})(?![A-Za-z])`, 'gi'))
    .map((text, i) => ({ text, hit: i % 2 === 1 }))
    .filter((p) => p.text !== '');
}

// Hides the word in a sentence.
export const blank = (sentence: string, word: string): string => splitWord(sentence, word).map((p) => (p.hit ? '___' : p.text)).join('');

export const primaryMeaning = (card: { meaning_vi: string }): string => parseMeanings(card.meaning_vi)[0]?.trim() ?? '';

export const distinctMeanings = (cards: { meaning_vi: string }[]): number =>
  new Set(cards.map((c) => normalize(primaryMeaning(c))).filter(Boolean)).size;

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

// One right answer plus up to three other cards' meanings; none of the asked card's own meanings may appear as a wrong one.
export function choiceOptions(card: Card, pool: Card[], random: () => number = Math.random): string[] {
  const taken = new Set(parseMeanings(card.meaning_vi).map(normalize));
  const wrong: string[] = [];
  for (const c of shuffle(pool, random)) {
    const meaning = primaryMeaning(c);
    if (wrong.length === 3 || !meaning || taken.has(normalize(meaning))) continue;
    taken.add(normalize(meaning));
    wrong.push(meaning);
  }
  return shuffle([primaryMeaning(card), ...wrong], random);
}
