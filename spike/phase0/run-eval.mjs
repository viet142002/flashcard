// node --env-file=.env run-eval.mjs <entries.jsonl> [model...]
import fs from 'node:fs';
import { lines, readJsonl } from './jsonl.mjs';
import { buildMessages, parseReply, callModel } from './ai.mjs';
import { toCsv } from './csv.mjs';

const [entriesFile, ...chosen] = process.argv.slice(2);
const models = chosen.length ? chosen : ['@cf/google/gemma-4-26b-a4b-it', '@cf/qwen/qwen3-30b-a3b-fp8'];
const { CF_ACCOUNT_ID: accountId, CF_API_TOKEN: token } = process.env;
if (!entriesFile || !accountId || !token) throw new Error('Cần file entries và CF_ACCOUNT_ID, CF_API_TOKEN trong .env');

const sentences = readJsonl('sentences.jsonl');
const meanings = new Map(sentences.map((s) => [s.word.toLowerCase(), new Set()]));
for await (const line of lines(entriesFile)) {
  const e = line.trim() ? JSON.parse(line) : null;
  if (e) e.meanings.forEach((m) => meanings.get(e.word)?.add(m));
}

fs.mkdirSync('data', { recursive: true });
fs.writeFileSync('data/raw.jsonl', '');
const rows = [];
for (const model of models) {
  for (const s of sentences) {
    const list = [...meanings.get(s.word.toLowerCase())];
    const res = await callModel(model, buildMessages(s.word, s.sentence, list), { accountId, token });
    const reply = res.error ? null : parseReply(res.text, list.length);
    fs.appendFileSync('data/raw.jsonl', JSON.stringify({ id: s.id, model, ...res }) + '\n');
    rows.push({ id: s.id, word: s.word, sentence: s.sentence, model,
      meaning_vi: reply?.meaning_vi ?? res.error ?? 'JSON sai', valid: Boolean(reply), ms: res.ms ?? 5000, ok: '' });
    // rewritten every call so a crash or quota stop keeps what already ran
    fs.writeFileSync('data/review.csv', toCsv(rows, ['id', 'word', 'sentence', 'model', 'meaning_vi', 'valid', 'ms', 'ok']));
    console.log(`${model} #${s.id} ${reply ? 'ok' : res.error ?? 'JSON sai'}`);
  }
}
