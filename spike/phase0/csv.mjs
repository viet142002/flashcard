const cell = (value) => {
  let s = String(value ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
};

export const toCsv = (rows, columns) =>
  '﻿' + [columns, ...rows.map((r) => columns.map((c) => r[c]))].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';

// Excel with a Vietnamese locale saves with ';', so the delimiter comes from the header line.
export function parseCsv(text) {
  const src = text.replace(/^﻿/, '');
  const header = src.split('\n', 1)[0];
  const delimiter = header.includes(';') ? ';' : ',';
  const rows = [[]];
  let field = '', quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (src[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === delimiter) { rows.at(-1).push(field); field = ''; }
    else if (c === '\n') { rows.at(-1).push(field); field = ''; rows.push([]); }
    else if (c !== '\r') field += c;
  }
  if (field || rows.at(-1).length) rows.at(-1).push(field);
  const [columns, ...data] = rows.filter((r) => r.length);
  return data.map((r) => Object.fromEntries(columns.map((c, i) => [c, r[i] ?? ''])));
}
