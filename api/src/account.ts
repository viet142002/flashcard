import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';

// FR-16. ai_cache is shared and keyed by a hash, so it holds nothing that points back to a user.
export const deleteAccountHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  await db.batch(['review_logs', 'review_states', 'cards', 'decks', 'ai_usage', 'shared_decks', 'reminders'].map((t) => db.prepare(`DELETE FROM ${t} WHERE user_id = ?`).bind(userId))
    // A blocked row stays: without it the person could delete their account and sign up again.
    .concat(db.prepare('DELETE FROM members WHERE blocked = 0 AND email = (SELECT lower(email) FROM users WHERE id = ?)').bind(userId),
      db.prepare('DELETE FROM users WHERE id = ?').bind(userId)));
  return c.json({ ok: true });
};
