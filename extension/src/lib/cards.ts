import type { CardRow, SyncItem } from '../types';

export interface SaveInput {
  cardId: string; deckId: string; word: string; lemma: string; ipa: string; example: string;
  sentence: string; sentenceVi: string; url: string; tags: string;
  meanings: { text: string; from: 'ai' | 'dict' | 'manual' }[];
  now: number;
}

function cardRow(i: SaveInput, extra: { deleted_at: number | null; updated_at: number }) {
  const meanings = i.meanings.map((m) => ({ ...m, text: m.text.trim() })).filter((m) => m.text);
  if (!meanings.length) throw new Error('no meaning selected');
  const source = meanings.some((m) => m.from === 'ai') ? 'ai' : meanings.some((m) => m.from === 'manual') ? 'manual' : 'dict';
  return {
    id: i.cardId, deck_id: i.deckId, word: i.word, lemma: i.lemma.toLowerCase(), meaning_vi: JSON.stringify(meanings.map((m) => m.text)),
    ipa: i.ipa, example: i.example, source_sentence: i.sentence, sentence_vi: i.sentenceVi, source_url: i.url, tags: i.tags, meaning_source: source, ...extra,
  };
}

export function buildSave(i: SaveInput): SyncItem[] {
  return [
    { table: 'cards', row: cardRow(i, { updated_at: i.now, deleted_at: null }) },
    { table: 'review_states', row: { card_id: i.cardId, state: 0, due_at: i.now, last_review_at: null, stability: 0, difficulty: 0, reps: 0, lapses: 0, updated_at: i.now } },
  ];
}

// Soft delete must carry a newer updated_at than the save, or the server keeps the card.
export function buildUndo(i: SaveInput, now: number): SyncItem[] {
  const at = Math.max(now, i.now + 1);
  return [{ table: 'cards', row: cardRow(i, { updated_at: at, deleted_at: at }) }];
}

export const cardMeanings = (json: string): string[] => {
  try { const v = JSON.parse(json); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
};

// The old meanings plus the new ones it does not have yet (FR-07).
export function mergeMeanings(old: CardRow, added: string[]): string[] {
  const out = cardMeanings(old.meaning_vi);
  const have = new Set(out.map((m) => m.toLowerCase()));
  for (const m of added.map((x) => x.trim()).filter(Boolean)) {
    if (!have.has(m.toLowerCase())) { out.push(m); have.add(m.toLowerCase()); }
  }
  return out;
}

// Rewrites the existing card; its schedule is left alone. `after` keeps it newer than the version it replaces.
export function buildCardUpdate(old: CardRow, meanings: string[], now: number, after = old.updated_at): SyncItem[] {
  return [{ table: 'cards', row: { ...old, meaning_vi: JSON.stringify(meanings), updated_at: Math.max(now, after + 1), deleted_at: null } }];
}

const MAX_URL = 2048;
// Query parameters that can carry a login or a signed link; the card only needs to find the page again.
const SECRET_PARAM = /token|secret|passw|pwd|signature|credential|session|jwt|api[-_]?key|^(key|sig|sid|code|auth|authorization)$/i;

export function cleanUrl(href: string): string {
  try {
    const u = new URL(href);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    u.hash = '';
    u.username = '';
    u.password = '';
    for (const name of [...new Set(u.searchParams.keys())]) if (SECRET_PARAM.test(name)) u.searchParams.delete(name);
    if (u.toString().length > MAX_URL) u.search = ''; // the API refuses longer values; a query string is the usual culprit
    return u.toString().slice(0, MAX_URL);
  } catch {
    return '';
  }
}
