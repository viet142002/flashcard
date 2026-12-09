import { Hono } from 'hono';
import { aiHandler } from './ai';
import { loginHandler, requireUser } from './auth';
import { lookupHandler } from './lookup';
import { pullHandler, pushHandler } from './sync';
import type { Deps, Env } from './types';

export type AppEnv = { Bindings: Env; Variables: { userId: string } };

export function createApp(deps: Deps) {
  const app = new Hono<AppEnv>();
  app.get('/health', (c) => c.json({ ok: true }));
  app.post('/auth/google', loginHandler(deps));
  app.post('/lookup', requireUser(deps), lookupHandler());
  app.post('/lookup/ai', requireUser(deps), aiHandler(deps));
  app.post('/sync/push', requireUser(deps), pushHandler());
  app.get('/sync/pull', requireUser(deps), pullHandler());
  return app;
}
