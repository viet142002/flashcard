import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';

export const settingsHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const body = await c.req.json<{ newPerDay?: unknown }>().catch(() => ({} as { newPerDay?: unknown }));
  const n = body.newPerDay;
  if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > 100) return c.json({ error: 'bad_request' }, 400);
  await c.env.DB.prepare('UPDATE users SET new_per_day = ? WHERE id = ?').bind(n, c.get('userId')).run();
  return c.json({ newPerDay: n });
};
