// FR-28: only two roles. Admins come from the ADMIN_EMAILS secret, so nothing on the web can create one.
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';
import { DEFAULT_LIMIT, utcDay } from './ai';
import { emailList, isAdmin } from './auth';

export const requireAdmin = (): MiddlewareHandler<AppEnv> => async (c, next) => {
  const user = await c.env.DB.prepare('SELECT email FROM users WHERE id = ?').bind(c.get('userId')).first<{ email: string }>();
  if (!user || !isAdmin(c.env, user.email)) return c.json({ error: 'forbidden' }, 403);
  await next();
};

type Row = { email: string; ai_limit: number; blocked?: number; used?: number };

// Workers AI gives the whole app 10,000 neurons a day and one call costs about 3.42 (phase 0), so this is an estimate.
const DAILY_CALLS = 2900;

export const listMembersHandler = (now: () => number): MiddlewareHandler<AppEnv> => async (c) => {
  // Full reads on purpose: both tables hold one row per person, and there are only a handful of people.
  const [members, users] = await c.env.DB.batch<Row>([
    c.env.DB.prepare('SELECT email, ai_limit, blocked FROM members'),
    c.env.DB.prepare('SELECT lower(u.email) AS email, u.ai_limit, COALESCE(a.count, 0) AS used FROM users u LEFT JOIN ai_usage a ON a.user_id = u.id AND a.day = ?').bind(utcDay(now())),
  ]);
  const invited = new Map(members!.results.map((m) => [m.email, m]));
  const registered = new Map(users!.results.map((u) => [u.email, u]));
  const emails = new Set([...invited.keys(), ...registered.keys(), ...emailList(c.env.ALLOWED_EMAILS), ...emailList(c.env.ADMIN_EMAILS)]);
  const ai = { used: users!.results.reduce((n, u) => n + u.used!, 0), capacity: DAILY_CALLS };
  return c.json({ ai, members: [...emails].sort().map((email) => ({
    email,
    registered: registered.has(email),
    aiLimit: registered.get(email)?.ai_limit ?? invited.get(email)?.ai_limit ?? DEFAULT_LIMIT,
    used: registered.get(email)?.used ?? 0,
    blocked: !isAdmin(c.env, email) && !!invited.get(email)?.blocked,
    admin: isAdmin(c.env, email),
  })) });
};

export const saveMemberHandler = (now: () => number): MiddlewareHandler<AppEnv> => async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const { aiLimit, blocked } = body;
  if (email.length > 254 || !/^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(email)) return c.json({ error: 'bad_request' }, 400);
  if (aiLimit !== undefined && !(Number.isInteger(aiLimit) && (aiLimit as number) >= 0 && (aiLimit as number) <= 500)) return c.json({ error: 'bad_request' }, 400);
  if (blocked !== undefined && typeof blocked !== 'boolean') return c.json({ error: 'bad_request' }, 400);
  if (blocked && isAdmin(c.env, email)) return c.json({ error: 'bad_request' }, 400);

  const db = c.env.DB;
  // A field left out keeps its stored value; a new row starts from the limit the account already has.
  const save = db.prepare(`INSERT INTO members (email, ai_limit, blocked, created_at)
      VALUES (?1, COALESCE(?2, (SELECT ai_limit FROM users WHERE lower(email) = ?1), ${DEFAULT_LIMIT}), COALESCE(?3, 0), ?4)
      ON CONFLICT (email) DO UPDATE SET ai_limit = COALESCE(?2, ai_limit), blocked = COALESCE(?3, blocked)`)
    .bind(email, aiLimit ?? null, blocked === undefined ? null : Number(blocked), now());
  await db.batch(aiLimit === undefined ? [save] : [save, db.prepare('UPDATE users SET ai_limit = ?1 WHERE lower(email) = ?2').bind(aiLimit, email)]);
  return c.json({ ok: true });
};
