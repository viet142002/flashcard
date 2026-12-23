import type { MiddlewareHandler } from 'hono';
import { DEFAULT_LIMIT } from './ai';
import type { AppEnv } from './app';
import { signSession, verifySession } from './session';
import type { Deps, Env } from './types';

// Absent in tests and local runs; counts are per Cloudflare location, so the limit is a brake and not a quota.
const tooMany = async (env: Env, key: string) => !!env.RATE_LIMITER && !(await env.RATE_LIMITER.limit({ key })).success;

export const requireUser = (deps: Deps): MiddlewareHandler<AppEnv> => async (c, next) => {
  const token = c.req.header('Authorization')?.match(/^Bearer (.+)$/)?.[1];
  const userId = token ? await verifySession(token, c.env.SESSION_SECRET, deps.now()) : null;
  if (!userId) return c.json({ error: 'unauthorized' }, 401);
  if (await tooMany(c.env, userId)) return c.json({ error: 'rate_limit' }, 429);
  c.set('userId', userId);
  await next();
};

// A session outlives a deleted account and a removed invitation. Goes after requireUser on every route but DELETE /me.
export const requireAccount = (): MiddlewareHandler<AppEnv> => async (c, next) => {
  const user = await c.env.DB.prepare('SELECT u.email, m.blocked FROM users u LEFT JOIN members m ON m.email = lower(u.email) WHERE u.id = ?')
    .bind(c.get('userId')).first<{ email: string; blocked: number | null }>();
  if (!user || !allowed(c.env, user.email, user.blocked)) return c.json({ error: 'unauthorized' }, 401);
  await next();
};

export const emailList = (value = '') => value.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean);
export const isAdmin = (env: Env, email: string) => emailList(env.ADMIN_EMAILS).includes(email.toLowerCase());

// `blocked` is the member row's flag, or null when the email has none. A block beats the ALLOWED_EMAILS secret.
export const allowed = (env: Env, email: string, blocked: number | null) =>
  isAdmin(env, email) || (blocked === null ? emailList(env.ALLOWED_EMAILS).includes(email.toLowerCase()) : !blocked);

export const loginHandler = (deps: Deps): MiddlewareHandler<AppEnv> => async (c) => {
  if (await tooMany(c.env, `ip:${c.req.header('CF-Connecting-IP') ?? ''}`)) return c.json({ error: 'rate_limit' }, 429);
  const body = await c.req.json<{ idToken?: unknown }>().catch(() => ({} as { idToken?: unknown }));
  if (typeof body.idToken !== 'string' || !body.idToken) return c.json({ error: 'bad_request' }, 400);
  const profile = await deps.verifyGoogle(body.idToken, c.env);
  if (!profile) return c.json({ error: 'invalid_token' }, 401);
  const member = await c.env.DB.prepare('SELECT ai_limit, blocked FROM members WHERE email = ?').bind(profile.email.toLowerCase()).first<{ ai_limit: number; blocked: number }>();
  if (!allowed(c.env, profile.email, member?.blocked ?? null)) return c.json({ error: 'not_invited' }, 403);

  const existing = await c.env.DB.prepare('SELECT id FROM users WHERE google_sub = ?').bind(profile.sub).first<{ id: string }>();
  let userId = existing?.id;
  if (!userId) {
    userId = deps.uuid();
    const now = deps.now();
    // seq 1 on both rows so a first pull (since = 0) delivers the default deck
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO users (id, google_sub, email, created_at, seq, ai_limit) VALUES (?, ?, ?, ?, 1, ?)')
        .bind(userId, profile.sub, profile.email, now, member?.ai_limit ?? DEFAULT_LIMIT),
      c.env.DB.prepare("INSERT INTO decks (id, user_id, name, is_default, updated_at, seq) VALUES (?, ?, 'Chung', 1, ?, 1)")
        .bind(deps.uuid(), userId, now),
    ]);
  }
  return c.json({ token: await signSession(userId, c.env.SESSION_SECRET, deps.now()), user: { id: userId, email: profile.email } });
};
