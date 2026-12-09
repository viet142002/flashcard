import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';
import { remainingToday } from './ai';
import type { Deps } from './types';

export const summaryHandler = (deps: Deps): MiddlewareHandler<AppEnv> => async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  const now = deps.now();
  const [due, recent, aiRemaining] = await Promise.all([
    db.prepare('SELECT COUNT(*) n FROM review_states s JOIN cards c ON c.id = s.card_id WHERE c.user_id = ? AND c.deleted_at IS NULL AND s.due_at <= ?')
      .bind(userId, now).first<{ n: number }>(),
    db.prepare('SELECT id, word, meaning_vi, updated_at FROM cards WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 5')
      .bind(userId).all(),
    remainingToday(db, userId, now),
  ]);
  return c.json({ due: due?.n ?? 0, aiRemaining, recent: recent.results });
};
