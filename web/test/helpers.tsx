import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import type { Api } from '../src/lib/api';
import { Db } from '../src/lib/db';
import { createSession } from '../src/lib/session';
import { createStore } from '../src/lib/store';
import type { Sync, SyncStatus } from '../src/lib/sync';
import { ServicesContext, type Services } from '../src/services';

let count = 0;
export const clock = { now: 1_000_000 };
const uuid = () => `00000000-0000-4000-8000-${String(++count).padStart(12, '0')}`;

export function makeServices(opts: { token?: string | null; status?: SyncStatus } = {}) {
  const storage = new Map<string, string>(opts.token === null ? [] : [['token', opts.token ?? 'T']]);
  const session = createSession({ getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => void storage.set(k, v), removeItem: (k) => void storage.delete(k) });
  const db = new Db(`svc-${++count}`);
  const store = createStore(db, { now: () => clock.now, uuid });
  const status = { current: opts.status ?? { running: false, last: null } };
  const api = {
    login: vi.fn(), lookup: vi.fn(async () => ({ ok: true, data: { lemma: '', found: false, ipa: '', entries: [] } })),
    push: vi.fn(), pull: vi.fn(), summary: vi.fn(async () => ({ ok: true, data: { due: 0, aiRemaining: 50, recent: [] } })),
  } as unknown as Api;
  const sync = {
    syncNow: vi.fn(async () => ({ ok: true, pushed: 0, pulled: 0 })), start: vi.fn(() => () => {}), pendingCount: vi.fn(async () => 0),
    getStatus: () => status.current, subscribe: () => () => {},
  } as unknown as Sync;
  const services: Services = { api, db, store, sync, session, renderGoogleButton: vi.fn() };
  return { services, db, store, session, api, sync, setStatus: (s: SyncStatus) => { status.current = s; } };
}

// A data router (not <MemoryRouter>) so pages can use useBlocker, as in the real app.
export function renderAt(ui: ReactElement, services: Services, path = '/', state?: unknown) {
  const router = createMemoryRouter([{ path: '*', element: ui }], { initialEntries: [{ pathname: path, state }] });
  return render(<ServicesContext.Provider value={services}><RouterProvider router={router} /></ServicesContext.Provider>);
}

export const seedDeck = (db: Db, id = 'deck-chung', name = 'Chung', isDefault = 1) =>
  db.decks.put({ id, name, is_default: isDefault, updated_at: 1, deleted_at: null, seq: 1 });
