export interface DictEntry { pos: string; ipa: string; meanings: string[]; examples: string[] }

const norm = (w: string) => w.trim().toLowerCase();

export function candidates(word: string): string[] {
  const w = norm(word);
  if (w.includes(' ')) return [w];
  const out = [w];
  const strip = (suffix: string, add = '') => { if (w.length > suffix.length + 1 && w.endsWith(suffix)) out.push(w.slice(0, -suffix.length) + add); };
  strip('ies', 'y'); strip('ied', 'y'); strip('es'); strip('s'); strip('ed'); strip('d'); strip('ing'); strip('ing', 'e');
  for (const stem of [...out.slice(1)]) if (/(.)\1$/.test(stem)) out.push(stem.slice(0, -1));
  return [...new Set(out)];
}

// Dictionary marks inflected forms as "Số nhiều của child", "quá khứ của go", ...
const FORM_OF = /(?:quá khứ|phân từ|số nhiều|ngôi thứ ba|cấp so sánh|cấp cao nhất|dạng)[^.]*\bcủa\s+([a-z][a-z' -]*)\.?\s*$/i;

const query = (db: D1Database, word: string) =>
  db.prepare('SELECT pos, ipa, meanings_json, examples_json FROM dictionary WHERE word = ?').bind(word);

type Row = { pos: string; ipa: string; meanings_json: string; examples_json: string };
const toEntries = (rows: Row[]): DictEntry[] => rows.map((r) => ({
  pos: r.pos, ipa: r.ipa, meanings: JSON.parse(r.meanings_json), examples: JSON.parse(r.examples_json),
}));

export async function resolveLemma(db: D1Database, word: string): Promise<{ lemma: string; entries: DictEntry[] }> {
  const w = norm(word);
  const tries = candidates(w);
  const found = await db.batch<Row>(tries.map((t) => query(db, t)));
  const i = found.findIndex((r) => r.results.length > 0);
  if (i < 0) return { lemma: w, entries: [] };

  let lemma = tries[i];
  let entries = toEntries(found[i].results);
  const base = entries.flatMap((e) => e.meanings).map((m) => FORM_OF.exec(m)?.[1]?.trim().toLowerCase()).find((b) => b && b !== lemma);
  if (base) {
    const baseRows = (await query(db, base).all<Row>()).results;
    if (baseRows.length) { lemma = base; entries = toEntries(baseRows); }
  }
  return { lemma, entries };
}
