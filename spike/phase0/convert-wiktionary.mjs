import fs from 'node:fs';
import { isMain, lines } from './jsonl.mjs';

export function toEntry(raw) {
  if (raw.lang_code !== 'en' || !raw.word) return null;
  const senses = raw.senses ?? [];
  const meanings = [...new Set([raw, ...senses]
    .flatMap((s) => s.translations ?? [])
    .filter((t) => (t.code ?? t.lang_code) === 'vi' && t.word)
    .map((t) => t.word.trim()))];
  if (!meanings.length) return null;
  return {
    word: raw.word.toLowerCase(),
    pos: raw.pos ?? '',
    ipa: raw.sounds?.find((s) => s.ipa)?.ipa ?? '',
    meanings,
    examples: senses.flatMap((s) => s.examples ?? []).map((e) => e.text).filter(Boolean).slice(0, 3),
  };
}

if (isMain(import.meta.url)) {
  const [input, output] = process.argv.slice(2);
  const out = fs.createWriteStream(output);
  let kept = 0;
  for await (const line of lines(input)) {
    const entry = line.trim() ? toEntry(JSON.parse(line)) : null;
    if (entry) { out.write(JSON.stringify(entry) + '\n'); kept++; }
  }
  out.end();
  console.log(`${kept} entries -> ${output}`);
}
