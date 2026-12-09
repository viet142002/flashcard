import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { aiHandler } from './ai';
import { loginHandler, requireUser } from './auth';
import { lookupHandler } from './lookup';
import { summaryHandler } from './summary';
import { pullHandler, pushHandler } from './sync';
import type { Deps, Env } from './types';

export type AppEnv = { Bindings: Env; Variables: { userId: string } };

export function createApp(deps: Deps) {
  const app = new Hono<AppEnv>();
  app.use('*', (c, next) => cors({
    origin: (origin) => ((c.env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).includes(origin) ? origin : null),
    allowHeaders: ['Authorization', 'Content-Type'],
    allowMethods: ['GET', 'POST', 'OPTIONS'],
  })(c, next));
  app.get('/health', (c) => c.json({ ok: true }));
  app.post('/auth/google', loginHandler(deps));
  app.post('/lookup', requireUser(deps), lookupHandler());
  app.post('/lookup/ai', requireUser(deps), aiHandler(deps));
  app.post('/sync/push', requireUser(deps), pushHandler());
  app.get('/sync/pull', requireUser(deps), pullHandler());
  app.get('/me/summary', requireUser(deps), summaryHandler(deps));
  return app;
}
