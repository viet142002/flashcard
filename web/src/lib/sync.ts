import type { ApiError, SyncItem } from '../types';
import type { Api } from './api';
import type { Db } from './db';

const BATCH = 20;
const MAX_PULL_PAGES = 50;
const PERIODIC_MS = 60_000;
const DEBOUNCE_MS = 1_000;

export type SyncResult = { ok: true; pushed: number; pulled: number } | { ok: false; error: ApiError };
export interface SyncStatus { running: boolean; last: SyncResult | null }

// The server rejects a row whose deck or card it has not seen, so parents always go first whatever order they were edited in.
const RANK = { decks: 0, cards: 1, review_states: 2, review_logs: 3 } as const;
const PKEY = { decks: 'id', cards: 'id', review_states: 'card_id', review_logs: 'id' } as const;

// Server rows are applied like this: newer updated_at wins; a row still waiting in the outbox only loses to a strictly newer one.
export async function applyItems(db: Db, items: SyncItem[]): Promise<number> {
  let applied = 0;
  await db.transaction('rw', [db.decks, db.cards, db.reviewStates, db.reviewLogs, db.outbox], async () => {
    for (const { table, row } of items) {
      const id = String(row[PKEY[table]]);
      if (table === 'review_logs') {
        if (!(await db.reviewLogs.get(id))) { await db.reviewLogs.put(row as never); applied++; }
        continue;
      }
      const target = (table === 'decks' ? db.decks : table === 'cards' ? db.cards : db.reviewStates) as unknown as { get(k: string): Promise<{ updated_at: number } | undefined>; put(r: unknown): Promise<unknown> };
      const local = await target.get(id);
      const pending = await db.outbox.get([table, id]);
      const incoming = row.updated_at as number;
      const wins = !local || (pending ? incoming > local.updated_at : incoming >= local.updated_at);
      if (!wins) continue;
      await target.put(row);
      if (pending) await db.outbox.delete([table, id]);
      applied++;
    }
  });
  return applied;
}

export function createSync(o: { db: Db; api: Api; now(): number; onAuthLost(): void }) {
  const { db, api } = o;
  let running: Promise<SyncResult> | null = null;
  let status: SyncStatus = { running: false, last: null };
  const listeners = new Set<() => void>();
  const setStatus = (next: SyncStatus) => { status = next; listeners.forEach((fn) => fn()); };

  const fail = (error: ApiError): SyncResult => {
    if (error === 'auth') o.onAuthLost();
    return { ok: false, error };
  };

  async function push(): Promise<{ pushed: number } | { error: ApiError }> {
    let pushed = 0;
    for (;;) {
      const rows = (await db.outbox.toArray()).sort((a, b) => RANK[a.table] - RANK[b.table] || a.at - b.at).slice(0, BATCH);
      if (!rows.length) return { pushed };
      const reply = await api.push(rows.map(({ table, row }) => ({ table, row })));
      if (!reply.ok) return { error: reply.error };
      // Drop only what was sent: a row edited again while the request was in flight has a newer `at` and stays.
      await db.transaction('rw', db.outbox, async () => {
        for (const r of rows) {
          const current = await db.outbox.get([r.table, r.id]);
          if (current && current.at === r.at) await db.outbox.delete([r.table, r.id]);
        }
      });
      pushed += rows.length;
    }
  }

  async function pull(): Promise<{ pulled: number } | { error: ApiError }> {
    let since = ((await db.meta.get('seq'))?.value as number | undefined) ?? 0;
    let pulled = 0;
    for (let page = 0; page < MAX_PULL_PAGES; page++) {
      const reply = await api.pull(since);
      if (!reply.ok) return { error: reply.error };
      pulled += await applyItems(db, reply.data.items);
      since = reply.data.seq;
      await db.meta.put({ key: 'seq', value: since });
      if (!reply.data.more) return { pulled };
    }
    return { error: 'server' }; // the server keeps saying "more" without moving the cursor
  }

  function syncNow(): Promise<SyncResult> {
    running ??= (async () => {
      setStatus({ running: true, last: status.last });
      let result: SyncResult;
      try {
        const up = await push();
        if ('error' in up) result = fail(up.error);
        else {
          const down = await pull();
          if ('error' in down) result = fail(down.error);
          else {
            await db.meta.put({ key: 'lastSyncAt', value: o.now() });
            result = { ok: true, pushed: up.pushed, pulled: down.pulled };
          }
        }
      } catch {
        result = { ok: false, error: 'server' }; // local database trouble: report instead of leaving "running" stuck
      }
      running = null;
      setStatus({ running: false, last: result });
      return result;
    })();
    return running;
  }

  const self = {
    syncNow,
    pendingCount: () => db.outbox.count(),
    getStatus: () => status,
    subscribe(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); },
    start(): () => void {
      const run = () => { void self.syncNow(); };
      let debounce: ReturnType<typeof setTimeout> | null = null;
      const onLocalChange = () => {
        if (debounce) clearTimeout(debounce);
        debounce = setTimeout(() => { debounce = null; run(); }, DEBOUNCE_MS);
      };
      window.addEventListener('focus', run);
      window.addEventListener('online', run);
      const interval = setInterval(run, PERIODIC_MS);
      const hook = () => { onLocalChange(); }; // one reference, so stop() can remove exactly what was added
      db.outbox.hook('creating', hook);
      db.outbox.hook('updating', hook);
      run();
      return () => {
        window.removeEventListener('focus', run);
        window.removeEventListener('online', run);
        clearInterval(interval);
        if (debounce) clearTimeout(debounce);
        db.outbox.hook('creating').unsubscribe(hook);
        db.outbox.hook('updating').unsubscribe(hook);
      };
    },
  };
  return self;
}

export type Sync = ReturnType<typeof createSync>;
