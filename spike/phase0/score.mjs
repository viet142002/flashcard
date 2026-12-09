import fs from 'node:fs';
import { isMain } from './jsonl.mjs';
import { parseCsv } from './csv.mjs';

export function summarize(rows) {
  const out = {};
  for (const [model, group] of Object.entries(Object.groupBy(rows, (r) => r.model))) {
    const times = group.map((r) => r.ms).filter(Number.isFinite).sort((a, b) => a - b);
    out[model] = {
      total: group.length,
      valid: group.filter((r) => r.valid).length,
      correct: group.filter((r) => r.valid && r.ok === '1').length,
      p95ms: times[Math.ceil(times.length * 0.95) - 1],
    };
  }
  return out;
}

if (isMain(import.meta.url)) {
  const rows = parseCsv(fs.readFileSync(process.argv[2] ?? 'data/review.csv', 'utf8'))
    .map((r) => ({ ...r, ok: r.ok.trim(), ms: r.ms === '' ? null : Number(r.ms), valid: r.valid.toLowerCase() === 'true' }));
  const unmarked = rows.filter((r) => r.valid && !['0', '1'].includes(r.ok)).length;
  if (unmarked) console.warn(`Còn ${unmarked} dòng hợp lệ chưa chấm cột ok.`);
  console.table(summarize(rows));
}
