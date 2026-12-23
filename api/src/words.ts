import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';
import { KNOWN_TAG, LEARNING_SQL } from './known';
import type { Deps } from './types';

const MAX_WORDS = 3000;
const KNOWN_DAYS = 90; // FSRS stability from which a word no longer needs pointing out

const firstMeaning = (json: string): string => {
  try { const v = JSON.parse(json); return Array.isArray(v) && typeof v[0] === 'string' ? v[0] : ''; } catch { return ''; }
};

// FR-29: what the extension marks on a page. The ready-made set is left out: its words are in every sentence.
export const wordsHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT c.id, c.word, c.lemma, c.meaning_vi FROM cards c LEFT JOIN review_states s ON s.card_id = c.id
      WHERE c.user_id = ? AND c.deleted_at IS NULL AND c.meaning_source != 'bo-san' AND COALESCE(s.stability, 0) < ${KNOWN_DAYS} AND ${LEARNING_SQL}
      ORDER BY c.updated_at DESC LIMIT ${MAX_WORDS}`).bind(c.get('userId')).all<{ id: string; word: string; lemma: string; meaning_vi: string }>();
  return c.json({ words: results.map(({ id, word, lemma, meaning_vi }) => ({ id, word, lemma, meaning: firstMeaning(meaning_vi) })) });
};

// "Đã thuộc" from the page. A route of its own because the extension does not hold the whole card a sync push needs.
export const markKnownHandler = (deps: Deps): MiddlewareHandler<AppEnv> => async (c) => {
  const { known } = await c.req.json<{ known?: unknown }>().catch(() => ({} as { known?: unknown }));
  if (typeof known !== 'boolean') return c.json({ error: 'bad_request' }, 400);
  const userId = c.get('userId');
  const id = c.req.param('id');
  const db = c.env.DB;
  const card = await db.prepare('SELECT tags, updated_at FROM cards WHERE id = ? AND user_id = ? AND deleted_at IS NULL').bind(id, userId).first<{ tags: string; updated_at: number }>();
  if (!card) return c.json({ error: 'not_found' }, 404);
  const others = card.tags.split(',').map((t) => t.trim()).filter((t) => t && t !== KNOWN_TAG);
  const tags = (known ? [...others, KNOWN_TAG] : others).join(', ');
  if (tags.length > 500) return c.json({ error: 'bad_request' }, 400);
  // Newer than the stored row, so a device holding the old one cannot write it back.
  await db.batch([
    db.prepare('UPDATE users SET seq = seq + 1 WHERE id = ?').bind(userId),
    db.prepare('UPDATE cards SET tags = ?, updated_at = ?, seq = (SELECT seq FROM users WHERE id = ?) WHERE id = ? AND user_id = ?')
      .bind(tags, Math.max(deps.now(), card.updated_at + 1), userId, id, userId),
  ]);
  return c.json({ ok: true });
};
