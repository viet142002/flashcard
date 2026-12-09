import Dexie, { type Table } from 'dexie';
import type { Card, Deck, ReviewLog, ReviewState, SyncTable } from '../types';

// One row waiting to be pushed; keyed by (table, id) so repeated edits keep only the newest version.
export interface OutboxRow { table: SyncTable; id: string; row: Record<string, unknown>; at: number }

export class Db extends Dexie {
  decks!: Table<Deck, string>;
  cards!: Table<Card, string>;
  reviewStates!: Table<ReviewState, string>;
  reviewLogs!: Table<ReviewLog, string>;
  outbox!: Table<OutboxRow, [string, string]>;
  meta!: Table<{ key: string; value: unknown }, string>;

  constructor(name = 'flashcard') {
    super(name);
    this.version(1).stores({
      decks: 'id, deleted_at',
      cards: 'id, deck_id, deleted_at, updated_at',
      reviewStates: 'card_id, due_at',
      reviewLogs: 'id, card_id, reviewed_at',
      outbox: '[table+id], at',
      meta: 'key',
    });
  }
}

export const db = new Db();
