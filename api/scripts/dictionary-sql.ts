export interface Entry { word: string; pos: string; ipa: string; meanings: string[]; examples: string[] }

const quote = (s: string) => `'${s.replaceAll("'", "''").replaceAll('\n', ' ').replaceAll('\r', ' ')}'`;
const union = (a: string[], b: string[]) => [...new Set([...a, ...b])];

// Merge entries that differ only by case, then cut into files of at most maxRows rows (one D1 row written per entry).
export function chunkDictionary(entries: Entry[], maxRows: number): string[] {
  const merged = new Map<string, Entry>();
  for (const e of entries) {
    const word = e.word.trim().toLowerCase();
    const key = `${word}\u0000${e.pos}`;
    const have = merged.get(key);
    merged.set(key, have
      ? { ...have, ipa: have.ipa || e.ipa, meanings: union(have.meanings, e.meanings), examples: union(have.examples, e.examples).slice(0, 3) }
      : { ...e, word, examples: e.examples.slice(0, 3) });
  }
  const lines = [...merged.values()].map((e) =>
    `INSERT OR REPLACE INTO dictionary (word, pos, ipa, meanings_json, examples_json) VALUES (${[e.word, e.pos, e.ipa, JSON.stringify(e.meanings), JSON.stringify(e.examples)].map(quote).join(', ')});`);
  const parts: string[] = [];
  for (let i = 0; i < lines.length; i += maxRows) parts.push(lines.slice(i, i + maxRows).join('\n') + '\n');
  return parts;
}
