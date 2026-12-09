import type { SyncItem } from './types';

export type Msg =
  | { type: 'session' }
  | { type: 'signIn' }
  | { type: 'signOut' }
  | { type: 'lookup'; word: string; sentence: string }
  | { type: 'lookupAi'; word: string; sentence: string }
  | { type: 'decks' }
  | { type: 'save'; changes: SyncItem[] }
  | { type: 'summary' };
