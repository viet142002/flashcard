import fs from 'node:fs';
import { isMain, lines } from './jsonl.mjs';

const quote = (s) => `'${String(s).replaceAll("'", "''")}'`;

export function toSql(entries) {
  const rows = entries.map((e) => {
    const values = [e.word, e.pos, e.ipa, JSON.stringify(e.meanings), JSON.stringify(e.examples)];
    return `INSERT INTO dictionary VALUES (${values.map(quote).join(', ')});`;
  });
  return [
    'CREATE TABLE IF NOT EXISTS dictionary (word TEXT, pos TEXT, ipa TEXT, meanings_json TEXT, examples_json TEXT);',
    'CREATE INDEX IF NOT EXISTS dictionary_word ON dictionary (word);',
    ...rows,
  ].join('\n') + '\n';
}

if (isMain(import.meta.url)) {
  const [input, output, limit] = process.argv.slice(2);
  const entries = [];
  let total = 0;
  for await (const line of lines(input)) {
    if (!line.trim()) continue;
    total++;
    if (entries.length < Number(limit)) entries.push(JSON.parse(line));
  }
  fs.writeFileSync(output, toSql(entries));
  console.log(`${entries.length}/${total} entries -> ${output}`);
}
