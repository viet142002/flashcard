export type Delimiter = '\t' | ',' | ';';
export interface Row { line: number; cells: string[] }
export interface Source { delimiter: Delimiter; anki: boolean; html: boolean; tagsColumn: number | null; body: string; skipped: number; skipColumns: number[] }

const NAMED: Record<string, Delimiter> = { tab: '\t', comma: ',', semicolon: ';', '\t': '\t', ',': ',', ';': ';' };

function guess(line: string): Delimiter {
  if (line.includes('\t')) return '\t';
  const commas = line.split(',').length, semis = line.split(';').length;
  if (commas === 1 && semis === 1) return '\t';
  return semis > commas ? ';' : ',';
}

// Anki puts "#key:value" lines before the data; they are settings, not cards.
export function readSource(text: string): Source {
  let body = text.replace(/^﻿/, '');
  const headers = new Map<string, string>();
  let skipped = 0;
  for (let m = /^#([^:\r\n]+):([^\r\n]*)\r?\n/.exec(body); m; m = /^#([^:\r\n]+):([^\r\n]*)\r?\n/.exec(body)) {
    headers.set(m[1].trim().toLowerCase(), m[2].trim().toLowerCase());
    body = body.slice(m[0].length);
    skipped++;
  }
  const tags = Number(headers.get('tags column'));
  return {
    delimiter: NAMED[headers.get('separator') ?? ''] ?? guess(body.split('\n', 1)[0]),
    anki: skipped > 0,
    html: headers.get('html') === 'true',
    tagsColumn: tags > 0 ? tags - 1 : null,
    body,
    skipped,
    // Anki's optional id, notetype and deck columns are not card content.
    skipColumns: ['guid column', 'notetype column', 'deck column'].map((k) => Number(headers.get(k)) - 1).filter((i) => i >= 0),
  };
}

export function parseTable(body: string, delimiter: Delimiter, skipped = 0): Row[] {
  const rows: Row[] = [];
  let cells: string[] = [], field = '', quoted = false;
  let line = skipped + 1, start = line, quoteLine = line;
  const endRow = () => {
    cells.push(field);
    if (cells.some((c) => c !== '')) rows.push({ line: start, cells });
    cells = []; field = '';
  };
  // A quote only wraps a cell when its closing quote ends the cell; otherwise it is ordinary text.
  // No closing quote at all stays a quoted cell, so it is reported below.
  const wraps = (from: number) => {
    for (let j = from + 1; j < body.length; j++) {
      if (body[j] !== '"') continue;
      if (body[j + 1] === '"') j++;
      else return [undefined, delimiter, '\r', '\n'].includes(body[j + 1]);
    }
    return true;
  };
  for (let i = 0; i < body.length; i++) {
    const c = body[i];
    if (c === '\n') line++;
    if (quoted) {
      if (c !== '"') field += c;
      else if (body[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && field === '' && wraps(i)) { quoted = true; quoteLine = line; }
    else if (c === delimiter) { cells.push(field); field = ''; }
    else if (c === '\n') { endRow(); start = line; }
    else if (c !== '\r') field += c;
  }
  if (quoted) throw new Error(`Thiếu dấu " đóng ở dòng ${quoteLine}.`);
  endRow();
  return rows;
}

export function writeTable(rows: string[][], delimiter: Delimiter, quoteAll: boolean): string {
  const cell = (s: string) => (quoteAll || s.includes(delimiter) || /[\r\n"]|^#/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);
  return rows.map((r) => r.map(cell).join(delimiter)).join('\r\n');
}
