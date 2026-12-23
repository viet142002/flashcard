// FR-14 on the web: a daily Web Push. The push carries no payload (nothing to encrypt); the service worker writes the text.
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from './app';
import { allowed } from './auth';
import { dueToday } from './summary';
import type { Env } from './types';

const MAX_DEVICES = 10;
const WINDOW = 30; // minutes: the run at the chosen time, and one retry after it
// The Worker calls whatever is stored, so only the browsers' own push services get in.
const PUSH_HOSTS = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];

function pushEndpoint(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 1000) return null;
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((h) => (h.startsWith('.') ? u.hostname.endsWith(h) : u.hostname === h)) ? raw : null;
  } catch { return null; }
}

export const reminderKeyHandler = (): MiddlewareHandler<AppEnv> => async (c) =>
  c.env.VAPID_PUBLIC_KEY && c.env.VAPID_PRIVATE_KEY ? c.json({ key: c.env.VAPID_PUBLIC_KEY }) : c.json({ error: 'not_configured' }, 404);

export const saveReminderHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
  const endpoint = pushEndpoint(body.endpoint);
  const minute = body.minute as number, tz = body.tz as number;
  if (!endpoint || !Number.isInteger(minute) || minute < 0 || minute > 1425 || minute % 15 || !Number.isInteger(tz) || Math.abs(tz) > 840) return c.json({ error: 'bad_request' }, 400);
  const userId = c.get('userId');
  const others = await c.env.DB.prepare('SELECT COUNT(*) n FROM reminders WHERE user_id = ? AND endpoint != ?').bind(userId, endpoint).first<{ n: number }>();
  if ((others?.n ?? 0) >= MAX_DEVICES) return c.json({ error: 'bad_request' }, 400);
  await c.env.DB.prepare(`INSERT INTO reminders (endpoint, user_id, minute, tz) VALUES (?1, ?2, ?3, ?4)
      ON CONFLICT (endpoint) DO UPDATE SET user_id = ?2, minute = ?3, tz = ?4`).bind(endpoint, userId, minute, tz).run();
  return c.json({ ok: true });
};

export const deleteReminderHandler = (): MiddlewareHandler<AppEnv> => async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => ({} as Record<string, unknown>));
  if (typeof body.endpoint !== 'string') return c.json({ error: 'bad_request' }, 400);
  await c.env.DB.prepare('DELETE FROM reminders WHERE endpoint = ? AND user_id = ?').bind(body.endpoint, c.get('userId')).run();
  return c.json({ ok: true });
};

const b64u = (bytes: ArrayBuffer | string) => btoa(typeof bytes === 'string' ? bytes : String.fromCharCode(...new Uint8Array(bytes)))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const unb64u = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

// RFC 8292: a short-lived token, signed with our key, that tells the push service who is sending.
async function vapidHeader(env: Env, endpoint: string, now: number): Promise<string> {
  const point = unb64u(env.VAPID_PUBLIC_KEY!); // 0x04, x, y
  const key = await crypto.subtle.importKey('jwk',
    { kty: 'EC', crv: 'P-256', x: b64u(point.slice(1, 33).buffer), y: b64u(point.slice(33).buffer), d: env.VAPID_PRIVATE_KEY },
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://flashcard-web.nqviet.workers.dev' };
  const body = `${b64u(JSON.stringify({ typ: 'JWT', alg: 'ES256' }))}.${b64u(JSON.stringify(claims))}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body));
  return `vapid t=${body}.${b64u(signature)}, k=${env.VAPID_PUBLIC_KEY}`;
}

type Due = { endpoint: string; user_id: string; tz: number; day: string; email: string; blocked: number | null };

// Run by cron every 15 minutes.
// shortcut: one subrequest per device and a free Worker allows 50 a run; queue them past a few dozen users.
export async function sendReminders(env: Env, now: number, send: (url: string, init: RequestInit) => Promise<Response> = fetch): Promise<void> {
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return;
  // local minute of the day = UTC minute - tz (Date.getTimezoneOffset); the day is the local one too.
  const { results } = await env.DB.prepare(`SELECT r.endpoint, r.user_id, r.tz, date(?1 / 1000 - r.tz * 60, 'unixepoch') AS day, u.email, m.blocked
      FROM reminders r JOIN users u ON u.id = r.user_id LEFT JOIN members m ON m.email = lower(u.email)
      WHERE ((?1 / 60000 - r.tz) % 1440) - r.minute BETWEEN 0 AND ${WINDOW - 1}
        AND COALESCE(r.last_day, '') != date(?1 / 1000 - r.tz * 60, 'unixepoch')`).bind(now).all<Due>();
  for (const r of results) {
    try {
      if (!allowed(env, r.email, r.blocked) || !(await dueToday(env.DB, r.user_id, now, r.tz))) continue;
      const res = await send(r.endpoint, { method: 'POST', headers: { Authorization: await vapidHeader(env, r.endpoint, now), TTL: '3600' } });
      if (res.status === 404 || res.status === 410) await env.DB.prepare('DELETE FROM reminders WHERE endpoint = ?').bind(r.endpoint).run();
      else if (res.ok) await env.DB.prepare('UPDATE reminders SET last_day = ? WHERE endpoint = ?').bind(r.day, r.endpoint).run();
      else console.warn('push_failed:', res.status);
    } catch (e) {
      console.warn('push_failed:', e instanceof Error ? e.message : 'unknown'); // one bad device must not stop the rest
    }
  }
}
