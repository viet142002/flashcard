// node scripts/load-dictionary.ts <entries.jsonl> <outDir> [maxRows=45000]
import fs from 'node:fs';
import path from 'node:path';
import { chunkDictionary, type Entry } from './dictionary-sql.ts';

const [input, outDir, max = '45000'] = process.argv.slice(2);
if (!input || !outDir) throw new Error('usage: node scripts/load-dictionary.ts <entries.jsonl> <outDir> [maxRows]');
const entries: Entry[] = fs.readFileSync(input, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l));
fs.mkdirSync(outDir, { recursive: true });
const parts = chunkDictionary(entries, Number(max));
parts.forEach((sql, i) => fs.writeFileSync(path.join(outDir, `dictionary-${String(i + 1).padStart(3, '0')}.sql`), sql));
console.log(`${entries.length} entries -> ${parts.length} files in ${outDir}`);
