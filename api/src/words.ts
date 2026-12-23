import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';

const MAX_WORDS = 3000;
const KNOWN_DAYS = 90; // FSRS stability from which a word no longer needs pointing out

const firstMeaning = (json: string): string => {
  try { const v = JSON.parse(json); return Array.isArray(v) && typeof v[0] === 'string' ? v[0] : ''; } catch { return ''; }
};

// FR-29: what the extension marks on a page. The ready-made set is left out: its words are in every sentence.
export const wordsHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT c.id, c.word, c.lemma, c.meaning_vi FROM cards c LEFT JOIN review_states s ON s.card_id = c.id
      WHERE c.user_id = ? AND c.deleted_at IS NULL AND c.meaning_source != 'bo-san' AND COALESCE(s.stability, 0) < ${KNOWN_DAYS}
      ORDER BY c.updated_at DESC LIMIT ${MAX_WORDS}`).bind(c.get('userId')).all<{ id: string; word: string; lemma: string; meaning_vi: string }>();
  return c.json({ words: results.map(({ id, word, lemma, meaning_vi }) => ({ id, word, lemma, meaning: firstMeaning(meaning_vi) })) });
};
