import { parseTable, readSource } from './csv';
import type { ImportReport, Store } from './store';
import { headerMapping, toImportRows, type ImportRow } from './transfer';

export const STARTER_NAME = 'Từ thông dụng';
export const loadStarterFile = async (): Promise<string> => {
  const res = await fetch('/tu-thong-dung.csv');
  if (!res.ok) throw new Error('Không tải được bộ từ.');
  return res.text();
};

export function parseStarter(text: string): ImportRow[] {
  const source = readSource(text);
  const [head, ...rows] = parseTable(source.body, source.delimiter, source.skipped);
  return toImportRows(rows, headerMapping(head!.cells)!, source);
}

// A ready-made set gets a deck of its own; words the user already has are left alone.
export async function addBundle(store: Store, rows: ImportRow[], name: string): Promise<ImportReport> {
  const deck = (await store.listDecks()).find((d) => d.name === name) ?? await store.createDeck(name);
  return store.importCards(rows, { deckId: deck.id, onDuplicate: 'skip', source: 'bo-san' });
}
