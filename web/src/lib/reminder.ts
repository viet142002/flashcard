// FR-14 on the web: this device's daily reminder. The server sends an empty push; sw.ts writes the notification.
import type { Api } from './api';
import type { Db } from './db';

export const DEFAULT_MINUTE = 20 * 60;
export interface Reminder { minute: number; endpoint: string }
export type ReminderResult = 'ok' | 'denied' | 'offline' | 'error';

export const reminderSupported = () => 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis;
export const storedReminder = async (db: Db) => (await db.meta.get('reminder'))?.value as Reminder | undefined;

const bytes = (b64u: string) => Uint8Array.from(atob(b64u.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const registration = () => navigator.serviceWorker.getRegistration(); // .ready would wait forever where none is registered

async function subscribe(api: Api): Promise<PushSubscription | 'offline' | 'error'> {
  const reg = await registration();
  if (!reg) return 'error';
  const key = await api.reminderKey();
  if (!key.ok) return key.error === 'offline' ? 'offline' : 'error';
  const options = { userVisibleOnly: true, applicationServerKey: bytes(key.data.key) };
  try {
    return await reg.pushManager.subscribe(options);
  } catch {
    await (await reg.pushManager.getSubscription())?.unsubscribe(); // an old subscription made with another key
    return reg.pushManager.subscribe(options);
  }
}

async function save(api: Api, db: Db, minute: number): Promise<ReminderResult> {
  const sub = await subscribe(api);
  if (typeof sub === 'string') return sub;
  const r = await api.saveReminder({ endpoint: sub.endpoint, minute, tz: new Date().getTimezoneOffset() });
  if (!r.ok) return r.error === 'offline' ? 'offline' : 'error';
  await db.meta.put({ key: 'reminder', value: { minute, endpoint: sub.endpoint } satisfies Reminder });
  return 'ok';
}

// Turns it on, or moves it to another time. Call from a click: the permission prompt needs one.
export async function enableReminder(api: Api, db: Db, minute: number): Promise<ReminderResult> {
  try {
    if ((await Notification.requestPermission()) !== 'granted') return 'denied';
    return await save(api, db, minute);
  } catch {
    return 'error';
  }
}

export async function disableReminder(api: Api, db: Db): Promise<void> {
  const stored = await storedReminder(db);
  if (!stored) return;
  await db.meta.delete('reminder');
  await api.deleteReminder(stored.endpoint);
  // Unsubscribing also covers a failed call: the next push gets 410 and the server drops the row.
  try { await (await (await registration())?.pushManager.getSubscription())?.unsubscribe(); } catch { /* nothing to undo */ }
}

// On each start: the time zone may have changed, and browsers can replace a subscription.
export async function refreshReminder(api: Api, db: Db): Promise<void> {
  const stored = await storedReminder(db);
  if (!stored || !reminderSupported() || Notification.permission !== 'granted') return;
  try { await save(api, db, stored.minute); } catch { /* tried again next start */ }
}
