import type { Card } from '../types';
import { writeTable, type Row } from './csv';
import { parseMeanings, parseTags } from './store';

export type Field = 'word' | 'meaning' | 'ipa' | 'example' | 'source_sentence' | 'sentence_vi' | 'source_url' | 'tags' | 'skip';
export interface ImportRow { line: number; word: string; meanings: string[]; ipa: string; example: string; source_sentence: string; sentence_vi: string; source_url: string; tags: string }
export const MAX_ROWS = 1000;
export const MAX_BYTES = 10 * 1024 * 1024;

const NAMES: Record<string, Field> = {
  word: 'word', term: 'word', front: 'word', 'từ': 'word',
  meaning: 'meaning', definition: 'meaning', back: 'meaning', 'nghĩa': 'meaning',
  ipa: 'ipa', 'phiên âm': 'ipa', example: 'example', 'ví dụ': 'example',
  source_sentence: 'source_sentence', 'câu gốc': 'source_sentence', sentence_vi: 'sentence_vi', 'dịch câu': 'sentence_vi',
  source_url: 'source_url', link: 'source_url', tags: 'tags', tag: 'tags',
};

export function headerMapping(cells: string[]): Field[] | null {
  const fields = cells.map((c) => NAMES[c.trim().toLowerCase().normalize('NFC')] ?? 'skip');
  return fields.includes('word') && fields.includes('meaning') ? fields : null;
}

const HTML = /<\/?(b|i|u|em|strong|div|span|p|br|ul|ol|li|font|img|a|table|tr|td)\b[^>]*>/i;

// DOMParser builds an inert document: nothing runs and nothing loads; only its text is kept.
function cleanCell(raw: string, html: boolean): string {
  let s = raw;
  if (html || HTML.test(s)) {
    s = s.replace(/<br\b[^>]*>|<\/(div|p|li|tr)>/gi, '\n');
    s = new DOMParser().parseFromString(s, 'text/html').body.textContent ?? '';
  }
  return s.replace(/\[sound:[^\]]*\]/g, '').trim().replace(/^'(?=[=+\-@])/, '');
}

export function toImportRows(rows: Row[], mapping: Field[], o: { html: boolean; anki: boolean }): ImportRow[] {
  return rows.map(({ line, cells }) => {
    const get = (f: Field) => mapping.map((m, i) => (m === f ? cleanCell(cells[i] ?? '', o.html) : '')).filter(Boolean).join('\n');
    const url = get('source_url');
    const tags = get('tags');
    return {
      line, word: get('word').replace(/\s+/g, ' '),
      meanings: get('meaning').split('\n').map((m) => m.trim()).filter(Boolean),
      ipa: get('ipa'), example: get('example'), source_sentence: get('source_sentence'), sentence_vi: get('sentence_vi'),
      // The card page opens this link, so anything but http(s) is dropped.
      source_url: /^https?:\/\//i.test(url) ? url : '',
      tags: parseTags(o.anki ? tags.replace(/\s+/g, ',') : tags.replaceAll('\n', ',')).join(', '),
    };
  });
}

// A leading = + - @ (or tab, CR) would run as a formula when the file is opened in a spreadsheet.
const safe = (s: string) => (/^[=+\-@\t\r]/.test(s) ? `'${s}` : s);
const meanings = (c: Card) => parseMeanings(c.meaning_vi).join('\n');

const COLUMNS = ['word', 'meaning', 'ipa', 'example', 'source_sentence', 'sentence_vi', 'source_url', 'tags'];
export function toCsvFile(cards: Card[]): string {
  const rows = cards.map((c) => [c.word, meanings(c), c.ipa, c.example, c.source_sentence, c.sentence_vi ?? '', c.source_url, c.tags].map(safe));
  return `﻿${writeTable([COLUMNS, ...rows], ',', true)}\r\n`;
}

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replace(/\r?\n/g, '<br>').replace(/[\t\r]/g, ' ');
export function toAnkiFile(cards: Card[]): string {
  const rows = cards.map((c) => [
    ...[c.word, meanings(c), c.ipa, c.example, c.source_sentence].map((v) => escape(safe(v))),
    safe(parseTags(c.tags).map((t) => t.replace(/\s+/g, '_')).join(' ')),
  ]);
  return `#separator:tab\n#html:true\n#tags column:6\n${writeTable(rows, '\t', false)}\r\n`;
}
