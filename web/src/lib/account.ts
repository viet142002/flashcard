import type { Db } from './db';

export const clearLocal = (db: Db) => db.transaction('rw', db.tables, async () => { for (const t of db.tables) await t.clear(); });

// The local data belongs to one account. A session that expired keeps it for the same person,
// but someone else signing in on this browser must not see it, let alone push it into their account.
export async function adoptAccount(db: Db, email: string): Promise<void> {
  const owner = (await db.meta.get('owner'))?.value as string | undefined;
  const next = email.toLowerCase();
  if (owner && owner !== next) await clearLocal(db);
  await db.meta.put({ key: 'owner', value: next });
}
