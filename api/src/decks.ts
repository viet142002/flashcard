import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';

export const decksHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const { results } = await c.env.DB.prepare('SELECT id, name, is_default FROM decks WHERE user_id = ? AND deleted_at IS NULL')
    .bind(c.get('userId')).all();
  return c.json({ decks: results });
};
