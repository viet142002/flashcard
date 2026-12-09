// node --env-file=.env run-eval.mjs <entries.jsonl> [model...]
import fs from 'node:fs';
import { isMain, lines, readJsonl } from './jsonl.mjs';
import { buildMessages, parseReply, callModel } from './ai.mjs';
import { toCsv } from './csv.mjs';

// Returns true when the run stopped on the daily quota, which all models share.
export async function evaluate({ sentences, meanings, models, call, onRow }) {
  for (const model of models) {
    for (const s of sentences) {
      const list = [...(meanings.get(s.word.toLowerCase()) ?? [])];
      const res = await call(model, buildMessages(s.word, s.sentence, list));
      if (res.error === 'http 429') return true;
      const reply = res.error ? null : parseReply(res.text, list.length);
      onRow({
        id: s.id, word: s.word, sentence: s.sentence, model,
        chosen: reply ? (list[reply.index] ?? '(tự dịch)') : '',
        meaning_vi: reply?.meaning_vi ?? res.error ?? 'JSON sai',
        valid: Boolean(reply),
        ms: res.error === 'timeout' ? 5000 : (res.ms ?? ''),
        ok: '',
      }, res);
    }
  }
  return false;
}

if (isMain(import.meta.url)) {
  const [entriesFile, ...chosen] = process.argv.slice(2);
  const models = chosen.length ? chosen : ['@cf/google/gemma-4-26b-a4b-it', '@cf/aisingapore/gemma-sea-lion-v4-27b-it'];
  const { CF_ACCOUNT_ID: accountId, CF_API_TOKEN: token } = process.env;
  if (!entriesFile || !accountId || !token) throw new Error('Cần file entries và CF_ACCOUNT_ID, CF_API_TOKEN trong .env');

  const sentences = readJsonl('sentences.jsonl');
  const meanings = new Map(sentences.map((s) => [s.word.toLowerCase(), new Set()]));
  for await (const line of lines(entriesFile)) {
    const e = line.trim() ? JSON.parse(line) : null;
    if (e) e.meanings.forEach((m) => meanings.get(e.word.toLowerCase())?.add(m));
  }

  fs.mkdirSync('data', { recursive: true });
  fs.writeFileSync('data/raw.jsonl', '');
  const rows = [];
  const columns = ['id', 'word', 'sentence', 'model', 'chosen', 'meaning_vi', 'valid', 'ms', 'ok'];
  const stopped = await evaluate({
    sentences, meanings, models,
    call: (model, messages) => callModel(model, messages, { accountId, token }),
    onRow: (row, res) => {
      rows.push(row);
      fs.appendFileSync('data/raw.jsonl', JSON.stringify({ id: row.id, model: row.model, ...res }) + '\n');
      // rewritten every call so a crash or quota stop keeps what already ran
      fs.writeFileSync('data/review.csv', toCsv(rows, columns));
      console.log(`${row.model} #${row.id} ${row.valid ? 'ok' : row.meaning_vi}`);
    },
  });
  if (stopped) {
    console.error('Hết hạn mức (http 429). Đã dừng; chạy lại sau 07:00 giờ Việt Nam.');
    process.exitCode = 1;
  }
}
