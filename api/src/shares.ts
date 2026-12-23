import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';
import type { Deps } from './types';

const MAX_CARDS = 1000; // one import takes no more
const MAX_BYTES = 1_500_000; // a D1 row holds 2 MB
const MAX_SHARES = 20;

const strings = (json: string): string[] => {
  try { const v = JSON.parse(json); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
};

export const createShareHandler = (deps: Deps): MiddlewareHandler<AppEnv> => async (c) => {
  const { deckId } = await c.req.json<{ deckId?: unknown }>().catch(() => ({} as { deckId?: unknown }));
  if (typeof deckId !== 'string') return c.json({ error: 'bad_request' }, 400);
  const userId = c.get('userId');
  const db = c.env.DB;
  const deck = await db.prepare('SELECT name FROM decks WHERE id = ? AND user_id = ? AND deleted_at IS NULL').bind(deckId, userId).first<{ name: string }>();
  if (!deck) return c.json({ error: 'not_found' }, 404);
  // Only what teaches the word. The source sentence, link and tags can give away what the owner was reading.
  const { results } = await db.prepare('SELECT word, meaning_vi, ipa, example FROM cards WHERE user_id = ? AND deck_id = ? AND deleted_at IS NULL LIMIT ?')
    .bind(userId, deckId, MAX_CARDS + 1).all<{ word: string; meaning_vi: string; ipa: string; example: string }>();
  if (!results.length) return c.json({ error: 'empty' }, 400);
  const json = JSON.stringify(results.map((r) => ({ word: r.word, meanings: strings(r.meaning_vi), ipa: r.ipa, example: r.example })));
  if (results.length > MAX_CARDS || new TextEncoder().encode(json).length > MAX_BYTES) return c.json({ error: 'too_big' }, 400);
  const mine = await db.prepare('SELECT COUNT(*) n, SUM(deck_id = ?) again FROM shared_decks WHERE user_id = ?').bind(deckId, userId).first<{ n: number; again: number | null }>();
  if ((mine?.n ?? 0) >= MAX_SHARES && !mine?.again) return c.json({ error: 'too_many' }, 400);
  // Sharing a deck again keeps its link and replaces what is behind it.
  const row = await db.prepare('INSERT INTO shared_decks (id, user_id, deck_id, name, count, cards_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (user_id, deck_id) DO UPDATE SET name = excluded.name, count = excluded.count, cards_json = excluded.cards_json, created_at = excluded.created_at RETURNING id')
    .bind(deps.uuid(), userId, deckId, deck.name, results.length, json, deps.now()).first<{ id: string }>();
  return c.json({ id: row!.id, count: results.length });
};

export const listSharesHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const { results } = await c.env.DB.prepare('SELECT id, deck_id, name, count FROM shared_decks WHERE user_id = ?').bind(c.get('userId')).all();
  return c.json({ shares: results });
};

export const getShareHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const row = await c.env.DB.prepare('SELECT name, cards_json FROM shared_decks WHERE id = ?').bind(c.req.param('id')).first<{ name: string; cards_json: string }>();
  return row ? c.json({ name: row.name, cards: JSON.parse(row.cards_json) }) : c.json({ error: 'not_found' }, 404);
};

export const deleteShareHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const { meta } = await c.env.DB.prepare('DELETE FROM shared_decks WHERE id = ? AND user_id = ?').bind(c.req.param('id'), c.get('userId')).run();
  return meta.changes ? c.json({ ok: true }) : c.json({ error: 'not_found' }, 404);
};
