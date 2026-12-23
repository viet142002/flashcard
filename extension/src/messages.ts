import type { SavedWord, SyncItem } from './types';

export type Msg =
  | { type: 'session' }
  | { type: 'signIn' }
  | { type: 'signOut' }
  | { type: 'lookup'; word: string; sentence: string }
  | { type: 'lookupAi'; word: string; sentence: string }
  | { type: 'decks' }
  | { type: 'words' }
  | { type: 'known'; word: SavedWord; known: boolean }
  | { type: 'save'; changes: SyncItem[] }
  | { type: 'summary' };
