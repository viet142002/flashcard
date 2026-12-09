import fs from 'node:fs';
import { isMain, lines } from './jsonl.mjs';

export function coverage(entries, words) {
  const wanted = words.map((w) => w.toLowerCase());
  const byWord = new Map();
  for (const e of entries) {
    const hit = byWord.get(e.word.toLowerCase()) ?? { meanings: new Set(), ipa: false };
    e.meanings.forEach((m) => hit.meanings.add(m));
    hit.ipa ||= Boolean(e.ipa);
    byWord.set(e.word.toLowerCase(), hit);
  }
  const found = wanted.filter((w) => byWord.has(w));
  return {
    total: wanted.length,
    found: found.length,
    withTwoMeanings: found.filter((w) => byWord.get(w).meanings.size >= 2).length,
    withIpa: found.filter((w) => byWord.get(w).ipa).length,
    missing: wanted.filter((w) => !byWord.has(w)),
  };
}

if (isMain(import.meta.url)) {
  const [entriesFile, wordsFile] = process.argv.slice(2);
  const words = fs.readFileSync(wordsFile, 'utf8').split('\n').map((w) => w.trim()).filter(Boolean);
  const wanted = new Set(words.map((w) => w.toLowerCase()));
  const entries = [];
  for await (const line of lines(entriesFile)) {
    const e = line.trim() ? JSON.parse(line) : null;
    if (e && wanted.has(e.word.toLowerCase())) entries.push(e);
  }
  console.log(JSON.stringify(coverage(entries, words), null, 2));
}
