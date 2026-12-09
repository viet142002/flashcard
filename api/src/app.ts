import { Hono } from 'hono';
import type { Deps, Env } from './types';

export type AppEnv = { Bindings: Env; Variables: { userId: string } };

export function createApp(deps: Deps) {
  const app = new Hono<AppEnv>();
  app.get('/health', (c) => c.json({ ok: true }));
  return app;
}
