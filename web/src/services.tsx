import { createContext, useContext } from 'react';
import type { Api } from './lib/api';
import type { Db } from './lib/db';
import type { Session } from './lib/session';
import type { Store } from './lib/store';
import type { Sync } from './lib/sync';

export interface Services {
  api: Api;
  db: Db;
  store: Store;
  sync: Sync;
  session: Session;
  renderGoogleButton(el: HTMLElement, onCredential: (idToken: string) => void): void;
}

export const ServicesContext = createContext<Services | null>(null);

export function useServices(): Services {
  const s = useContext(ServicesContext);
  if (!s) throw new Error('ServicesContext missing');
  return s;
}
