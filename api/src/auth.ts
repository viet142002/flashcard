import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';
import { signSession, verifySession } from './session';
import type { Deps, Env } from './types';

export const requireUser = (deps: Deps): MiddlewareHandler<AppEnv> => async (c, next) => {
  const token = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  const userId = token ? await verifySession(token, c.env.SESSION_SECRET, deps.now()) : null;
  if (!userId) return c.json({ error: 'unauthorized' }, 401);
  c.set('userId', userId);
  await next();
};

// A session outlives a deleted account. Goes after requireUser on routes that do not already check.
export const requireAccount = (): MiddlewareHandler<AppEnv> => async (c, next) => {
  if (!(await c.env.DB.prepare('SELECT 1 x FROM users WHERE id = ?').bind(c.get('userId')).first())) return c.json({ error: 'unauthorized' }, 401);
  await next();
};

const allowed = (env: Env, email: string) =>
  env.ALLOWED_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());

export const loginHandler = (deps: Deps): MiddlewareHandler<AppEnv> => async (c) => {
  const body = await c.req.json<{ idToken?: unknown }>().catch(() => ({} as { idToken?: unknown }));
  if (typeof body.idToken !== 'string' || !body.idToken) return c.json({ error: 'bad_request' }, 400);
  const profile = await deps.verifyGoogle(body.idToken, c.env);
  if (!profile) return c.json({ error: 'invalid_token' }, 401);
  if (!allowed(c.env, profile.email)) return c.json({ error: 'not_invited' }, 403);

  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE google_sub = ?').bind(profile.sub).first<{ id: string }>();
  let userId = existing?.id;
  if (!userId) {
    userId = deps.uuid();
    const now = deps.now();
    // seq 1 on both rows so a first pull (since = 0) delivers the default deck
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO users (id, google_sub, email, created_at, seq) VALUES (?, ?, ?, ?, 1)')
        .bind(userId, profile.sub, profile.email, now),
      c.env.DB.prepare("INSERT INTO decks (id, user_id, name, is_default, updated_at, seq) VALUES (?, ?, 'Chung', 1, ?, 1)")
        .bind(deps.uuid(), userId, now),
    ]);
  }
  return c.json({ token: await signSession(userId, c.env.SESSION_SECRET, deps.now()), user: { id: userId, email: profile.email } });
};
