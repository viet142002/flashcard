import type { Db } from './db';
import { clearBests } from './gamebest';

export async function clearLocal(db: Db) {
  await db.transaction('rw', db.tables, async () => { for (const t of db.tables) await t.clear(); });
  clearBests();
}

// The local data belongs to one account. A session that expired keeps it for the same person,
// but someone else signing in on this browser must not see it, let alone push it into their account.
// Returns how many unsynced changes stand in the way (nothing is touched then); 0 means the account was adopted.
export async function adoptAccount(db: Db, email: string, discard = false): Promise<number> {
  const owner = (await db.meta.get('owner'))?.value as string | undefined;
  const next = email.toLowerCase();
  if (owner && owner !== next) {
    const pending = await db.outbox.count();
    if (pending && !discard) return pending;
    await clearLocal(db);
  }
  await db.meta.put({ key: 'owner', value: next });
  return 0;
}
