import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';
import { DEFAULT_LIMIT, remainingToday } from './ai';
import { LEARNING_SQL } from './known';
import type { Deps } from './types';

const DAY = 86_400_000;
const NEW_PER_DAY = 20; // default of users.new_per_day, same as web/src/lib/study.ts
const MAX_NEW_PER_DAY = 100; // what /me/settings accepts

// tz is the client's Date.getTimezoneOffset() in minutes; clients that do not send it get UTC days.
function localToday(now: number, tz: string | number | undefined): number {
  const n = Number(tz);
  const offset = (Number.isInteger(n) && Math.abs(n) <= 840 ? n : 0) * 60_000;
  return Math.floor((now - offset) / DAY) * DAY + offset;
}

// Same count as the web's Today screen: reviews due before local midnight plus today's remaining new cards.
export async function dueToday(db: D1Database, userId: string, now: number, tz: string | number | undefined): Promise<number> {
  const today = localToday(now, tz);
  const tomorrow = today + DAY;
  const [due, fresh, introduced, user] = await Promise.all([
    db.prepare(`SELECT COUNT(*) n FROM review_states s JOIN cards c ON c.id = s.card_id WHERE s.user_id = ? AND s.reps > 0 AND s.due_at < ? AND c.deleted_at IS NULL AND ${LEARNING_SQL}`)
      .bind(userId, tomorrow).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) n FROM (SELECT 1 FROM cards c LEFT JOIN review_states s ON s.card_id = c.id WHERE c.user_id = ? AND c.deleted_at IS NULL AND COALESCE(s.reps, 0) = 0 AND ${LEARNING_SQL} LIMIT ?)`)
      .bind(userId, MAX_NEW_PER_DAY).first<{ n: number }>(),
    db.prepare('SELECT COUNT(DISTINCT card_id) n FROM review_logs l WHERE user_id = ? AND reviewed_at >= ? AND reviewed_at < ? AND NOT EXISTS (SELECT 1 FROM review_logs p WHERE p.card_id = l.card_id AND p.reviewed_at < ?)')
      .bind(userId, today, tomorrow, today).first<{ n: number }>(),
    db.prepare('SELECT new_per_day FROM users WHERE id = ?').bind(userId).first<{ new_per_day: number }>(),
  ]);
  return (due?.n ?? 0) + Math.min(fresh?.n ?? 0, Math.max(0, (user?.new_per_day ?? NEW_PER_DAY) - (introduced?.n ?? 0)));
}

export const summaryHandler = (deps: Deps): MiddlewareHandler<AppEnv> => async (c) => {
  const userId = c.get('userId');
  const db = c.env.DB;
  const now = deps.now();
  const [due, recent, aiRemaining, user] = await Promise.all([
    dueToday(db, userId, now, c.req.query('tz')),
    db.prepare('SELECT id, word, meaning_vi, updated_at FROM cards WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC LIMIT 5')
      .bind(userId).all(),
    remainingToday(db, userId, now),
    db.prepare('SELECT ai_limit FROM users WHERE id = ?').bind(userId).first<{ ai_limit: number }>(),
  ]);
  return c.json({ due, aiRemaining, aiLimit: user?.ai_limit ?? DEFAULT_LIMIT, recent: recent.results });
};
