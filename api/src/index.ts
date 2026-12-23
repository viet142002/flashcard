import { createApp } from './app';
import { realDeps } from './deps';
import { sendReminders } from './reminders';
import type { Env } from './types';

const app = createApp(realDeps);

export default {
  fetch: app.fetch,
  scheduled: (event: ScheduledController, env: Env, ctx: ExecutionContext) => ctx.waitUntil(sendReminders(env, event.scheduledTime)),
};
