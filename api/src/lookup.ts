import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';
import { aiCacheKey } from './aicache';
import { resolveLemma } from './lemma';

export const lookupHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const body = await c.req.json<{ word?: unknown; sentence?: unknown }>().catch(() => ({} as { word?: unknown; sentence?: unknown }));
  const word = typeof body.word === 'string' ? body.word.trim() : '';
  const sentence = body.sentence === undefined ? '' : body.sentence;
  if (!word || word.length > 64 || typeof sentence !== 'string' || sentence.length > 300) return c.json({ error: 'bad_request' }, 400);

  const { lemma, entries } = await resolveLemma(c.env.DB, word);
  let ai = null;
  if (sentence.trim()) {
    const hit = await c.env.DB.prepare('SELECT result_json FROM ai_cache WHERE key = ?')
      .bind(await aiCacheKey(lemma, sentence)).first<{ result_json: string }>();
    ai = hit ? JSON.parse(hit.result_json) : null;
  }
  // The whole row, so the client can push it back with one more meaning (FR-07). Older cards may hold the inflected word as lemma.
  const duplicate = await c.env.DB.prepare('SELECT id, deck_id, word, lemma, meaning_vi, ipa, example, source_sentence, sentence_vi, source_url, tags, meaning_source, updated_at FROM cards WHERE user_id = ? AND lemma IN (?, ?) AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 1')
    .bind(c.get('userId'), lemma, word.toLowerCase()).first();
  return c.json({ lemma, found: entries.length > 0, ipa: entries.find((e) => e.ipa)?.ipa ?? '', entries, ai, duplicate });
};
