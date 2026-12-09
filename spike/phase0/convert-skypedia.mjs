// node convert-skypedia.mjs <dictionary_en_vi.db> <out.jsonl>
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { isMain } from './jsonl.mjs';

const POS = { N: 'noun', V: 'verb', A: 'adj', E: 'prep' };

export function* toEntries(db) {
  const ipa = new Map();
  for (const p of db.prepare('SELECT word_id, ipa FROM pronunciations ORDER BY id').all()) {
    if (!ipa.has(p.word_id)) ipa.set(p.word_id, p.ipa);
  }
  const rows = db.prepare(`
    SELECT w.id, w.word, d.pos, d.definition, wd.example
    FROM words w
    JOIN word_definitions wd ON wd.word_id = w.id
    JOIN definitions d ON d.id = wd.definition_id
    WHERE w.lang_code = 'en'
    ORDER BY w.id, d.pos, wd.id`).iterate();
  let key, entry;
  for (const r of rows) {
    const next = `${r.id} ${r.pos}`;
    if (next !== key) {
      if (entry) yield entry;
      key = next;
      entry = { word: r.word.toLowerCase(), pos: POS[r.pos] ?? r.pos ?? '', ipa: ipa.get(r.id) ?? '', meanings: [], examples: [] };
    }
    if (!entry.meanings.includes(r.definition)) entry.meanings.push(r.definition);
    if (r.example && entry.examples.length < 3 && !entry.examples.includes(r.example)) entry.examples.push(r.example);
  }
  if (entry) yield entry;
}

if (isMain(import.meta.url)) {
  const [input, output] = process.argv.slice(2);
  const out = fs.createWriteStream(output);
  let count = 0;
  for (const entry of toEntries(new DatabaseSync(input, { readOnly: true }))) {
    out.write(JSON.stringify(entry) + '\n');
    count++;
  }
  out.end();
  console.log(`${count} entries -> ${output}`);
}
