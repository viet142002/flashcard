import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { listMembersHandler, requireAdmin, saveMemberHandler } from './admin';
import { aiHandler, translateHandler } from './ai';
import { getArticleHandler, ingestHandler, listArticlesHandler } from './articles';
import { loginHandler, requireAccount, requireUser } from './auth';
import { deleteAccountHandler } from './account';
import { decksHandler } from './decks';
import { settingsHandler } from './settings';
import { createShareHandler, deleteShareHandler, getShareHandler, listSharesHandler } from './shares';
import { lookupHandler } from './lookup';
import { deleteReminderHandler, reminderKeyHandler, saveReminderHandler } from './reminders';
import { summaryHandler } from './summary';
import { markKnownHandler, wordsHandler } from './words';
import { pullHandler, pushHandler } from './sync';
import type { Deps, Env } from './types';

export type AppEnv = { Bindings: Env; Variables: { userId: string } };

export function createApp(deps: Deps) {
  const app = new Hono<AppEnv>();
  app.use('*', (c, next) => cors({
    origin: (origin) => ((c.env.ALLOWED_ORIGINS ?? '').split(',').map((o) => o.trim()).includes(origin) ? origin : null),
    allowHeaders: ['Authorization', 'Content-Type'],
    allowMethods: ['GET', 'POST', 'DELETE', 'OPTIONS'],
  })(c, next));
  app.get('/health', (c) => c.json({ ok: true }));
  app.post('/auth/google', loginHandler(deps));
  app.post('/ingest/articles', ingestHandler(deps)); // the crawler's own key, no user session
  app.get('/articles', requireUser(deps), requireAccount(), listArticlesHandler());
  app.get('/articles/:id', requireUser(deps), requireAccount(), getArticleHandler());
  app.post('/lookup', requireUser(deps), requireAccount(), lookupHandler());
  app.post('/lookup/ai', requireUser(deps), requireAccount(), aiHandler(deps));
  app.post('/translate', requireUser(deps), requireAccount(), translateHandler(deps));
  app.get('/decks', requireUser(deps), requireAccount(), decksHandler());
  app.get('/words', requireUser(deps), requireAccount(), wordsHandler());
  app.post('/words/:id/known', requireUser(deps), requireAccount(), markKnownHandler(deps));
  app.post('/me/settings', requireUser(deps), requireAccount(), settingsHandler());
  app.post('/shares', requireUser(deps), requireAccount(), createShareHandler(deps));
  app.get('/shares', requireUser(deps), requireAccount(), listSharesHandler());
  app.get('/shares/:id', requireUser(deps), requireAccount(), getShareHandler());
  app.delete('/shares/:id', requireUser(deps), requireAccount(), deleteShareHandler());
  app.post('/sync/push', requireUser(deps), requireAccount(), pushHandler());
  app.get('/sync/pull', requireUser(deps), requireAccount(), pullHandler());
  app.get('/me/summary', requireUser(deps), requireAccount(), summaryHandler(deps));
  app.delete('/me', requireUser(deps), deleteAccountHandler());
  app.get('/me/reminder/key', requireUser(deps), requireAccount(), reminderKeyHandler());
  app.post('/me/reminder', requireUser(deps), requireAccount(), saveReminderHandler());
  app.delete('/me/reminder', requireUser(deps), requireAccount(), deleteReminderHandler());
  app.get('/admin/members', requireUser(deps), requireAccount(), requireAdmin(), listMembersHandler(deps.now));
  app.post('/admin/members', requireUser(deps), requireAccount(), requireAdmin(), saveMemberHandler(deps.now));
  return app;
}
