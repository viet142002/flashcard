import { Hono } from 'hono';
import { loginHandler, requireUser } from './auth';
import { lookupHandler } from './lookup';
import type { Deps, Env } from './types';

export type AppEnv = { Bindings: Env; Variables: { userId: string } };

export function createApp(deps: Deps) {
  const app = new Hono<AppEnv>();
  app.get('/health', (c) => c.json({ ok: true }));
  app.post('/auth/google', loginHandler(deps));
  app.post('/lookup', requireUser(deps), lookupHandler());
  return app;
}
