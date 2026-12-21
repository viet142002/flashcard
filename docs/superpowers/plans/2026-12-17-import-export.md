# Nhập và xuất thẻ trên web: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nhập thẻ từ file hoặc đoạn text của Quizlet, Anki; xuất CSV và TSV cho Anki (FR-15, màn A8).

**Architecture:** Hàm thuần đọc, làm sạch, ghi text (`csv.ts`, `transfer.ts`); `store.importCards` ghi vào Dexie và hàng đợi đồng bộ sẵn có; một trang `/import` nối hai phần.

**Tech Stack:** React, TypeScript, Dexie, Vitest (happy-dom). Không thêm dependency.

**Spec:** `docs/superpowers/specs/2026-12-17-import-export-design.md`

## Global Constraints

- Chỉ sửa `web/` và `docs/`, `AGENTS.md`. Không đổi API, D1, extension, `package.json`.
- Giới hạn một lần nhập: 1.000 dòng và 2 MB (`2 * 1024 * 1024` byte). Vượt thì không nhập phần nào.
- Xuất: ô bắt đầu bằng `=`, `+`, `-`, `@`, tab, CR được thêm `'`.
- Nội dung nhập chỉ hiển thị dạng text; không `innerHTML`.
- Giao diện tiếng Việt, sáng/tối theo hệ thống, đủ trạng thái tải, trống, lỗi, bình thường.
- Test ở `web/test/`; lệnh chạy trong `web/`.
- Commit: theo `AGENTS.md` phải được chủ dự án đồng ý; không thêm dòng `Co-Authored-By`.

## Review Focus

1. File không phải UTF-8 (Excel lưu "Unicode Text" hoặc ANSI): báo lỗi, không tạo thẻ chữ vỡ. (Task 4)
2. Ô mở `"` mà không đóng: báo lỗi kèm số dòng, không nuốt cả file thành một thẻ. (Task 1)
3. Dòng thiếu cột: thành dòng lỗi "thiếu nghĩa", không làm hỏng dòng khác. (Task 3)
4. Link `javascript:` hoặc `data:` trong file: bỏ link, vì màn chi tiết mở link này. (Task 2)
5. Bấm "Nhập" hai lần liên tiếp: chỉ nhập một lần. (Task 4)

---

### Task 1: Đọc và ghi bảng text

**Files:**
- Create: `web/src/lib/csv.ts`
- Test: `web/test/csv.test.ts`

**Interfaces — Produces:**
```ts
export type Delimiter = '\t' | ',' | ';';
export interface Row { line: number; cells: string[] } // line: số dòng trong file, từ 1
export interface Source { delimiter: Delimiter; anki: boolean; html: boolean; tagsColumn: number | null; body: string; skipped: number }
export function readSource(text: string): Source;   // bỏ BOM và các dòng '#' ở đầu; skipped = số dòng đã bỏ
export function parseTable(body: string, delimiter: Delimiter, skipped?: number): Row[]; // ném Error
export function writeTable(rows: string[][], delimiter: Delimiter, quoteAll: boolean): string; // nối bằng '\r\n'
```

- [ ] **Step 1: Viết test**

```ts
import { describe, expect, test } from 'vitest';
import { parseTable, readSource, writeTable } from '../src/lib/csv';

const cells = (body: string, d: ',' | '\t' | ';' = ',') => parseTable(body, d).map((r) => r.cells);

describe('readSource', () => {
  test('header Anki', () => {
    const s = readSource('﻿#separator:tab\n#html:true\n#tags column:3\nbank\tbờ\ta b\n');
    expect(s).toMatchObject({ delimiter: '\t', anki: true, html: true, tagsColumn: 2, skipped: 3, body: 'bank\tbờ\ta b\n' });
  });
  test('đoán dấu phân cách theo dòng đầu', () => {
    expect(readSource('a\tb, c').delimiter).toBe('\t');
    expect(readSource('a;b;c,d').delimiter).toBe(';');
    expect(readSource('a,b').delimiter).toBe(',');
    expect(readSource('a').delimiter).toBe('\t');
    expect(readSource('a,b').anki).toBe(false);
  });
});

describe('parseTable', () => {
  test('ngoặc kép, dấu phân cách và xuống dòng trong ô; bỏ dòng trống', () => {
    expect(cells('"a,b","c ""d""","e\nf"\r\n\r\ng,h,i\r\n')).toEqual([['a,b', 'c "d"', 'e\nf'], ['g', 'h', 'i']]);
  });
  test('dấu " giữa ô là ký tự thường', () => {
    expect(cells('5" pipe,ống 5"')).toEqual([['5" pipe', 'ống 5"']]);
  });
  test('số dòng tính cả header đã bỏ và ô nhiều dòng', () => {
    expect(parseTable('"a\nb",c\nd,e', ',', 2).map((r) => r.line)).toEqual([3, 5]);
  });
  test('ô không đóng ngoặc thì báo lỗi kèm số dòng', () => {
    expect(() => parseTable('a,b\n"c,d\ne,f', ',')).toThrow(/dòng 2/);
  });
});

test('writeTable: quoteAll, hoặc chỉ quote khi cần', () => {
  expect(writeTable([['a', 'b"c']], ',', true)).toBe('"a","b""c"');
  expect(writeTable([['#x', '"y', 'z', 'a\tb']], '\t', false)).toBe('"#x"\t"""y"\tz\t"a\tb"');
});
```

- [ ] **Step 2:** Run `npx vitest run test/csv.test.ts`. Expected: FAIL (chưa có `../src/lib/csv`).
- [ ] **Step 3:** Viết `csv.ts`. Máy trạng thái của `parseCsv` trong `spike/phase0/csv.mjs` dùng làm gốc, sửa: `"` chỉ mở quote khi ô đang rỗng; đếm dòng; ném `Error('Thiếu dấu " đóng ở dòng N.')`. Không quoteAll: chỉ quote ô chứa dấu phân cách, `\n`, `\r`, `"`, hoặc bắt đầu bằng `#`.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): text table reader and writer`.

### Task 2: Làm sạch, ghép cột, tạo file xuất

**Files:**
- Create: `web/src/lib/transfer.ts`
- Test: `web/test/transfer.test.ts`

**Interfaces — Consumes:** `Row`, `writeTable`, `readSource`, `parseTable` (Task 1); `parseMeanings`, `parseTags` (`store.ts`); `Card` (`types.ts`).

**Interfaces — Produces:**
```ts
export type Field = 'word' | 'meaning' | 'ipa' | 'example' | 'source_sentence' | 'sentence_vi' | 'source_url' | 'tags' | 'skip';
export interface ImportRow { line: number; word: string; meanings: string[]; ipa: string; example: string; source_sentence: string; sentence_vi: string; source_url: string; tags: string }
export const MAX_ROWS = 1000;
export const MAX_BYTES = 2 * 1024 * 1024;
export function headerMapping(cells: string[]): Field[] | null; // null nếu không phải dòng tiêu đề
export function toImportRows(rows: Row[], mapping: Field[], o: { html: boolean; anki: boolean }): ImportRow[];
export function toCsvFile(cards: Card[]): string;
export function toAnkiFile(cards: Card[]): string;
```

- [ ] **Step 1: Viết test**

```ts
import { describe, expect, test } from 'vitest';
import { parseTable, readSource } from '../src/lib/csv';
import { headerMapping, toAnkiFile, toCsvFile, toImportRows, type Field } from '../src/lib/transfer';
import type { Card } from '../src/types';

const one = (cells: string[], mapping: Field[], o = { html: false, anki: false }) => toImportRows([{ line: 1, cells }], mapping, o)[0];
const card = (over: Partial<Card> = {}): Card => ({ id: 'x', deck_id: 'd', word: 'bank', lemma: 'bank', meaning_vi: '["bờ sông","ngân hàng"]', ipa: '/bæŋk/', example: 'On the bank.',
  source_sentence: 'He sat, "quietly".', sentence_vi: 'Anh ấy ngồi.', source_url: 'https://a.b/c', tags: 'river, phrasal verb', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1, ...over });

describe('làm sạch', () => {
  test('gỡ HTML, sound và tách nghĩa theo dòng, không theo ; hay ,', () => {
    const r = one(['<b>bank</b>[sound:a.mp3]', '<div>bờ; sông, lạch</div><div>ngân hàng</div>'], ['word', 'meaning']);
    expect(r.word).toBe('bank');
    expect(r.meanings).toEqual(['bờ; sông, lạch', 'ngân hàng']);
  });
  test('dấu < thường không bị coi là HTML', () => {
    expect(one(['lt', 'a < b > c'], ['word', 'meaning']).meanings).toEqual(['a < b > c']);
  });
  test('bỏ dấu \' chống công thức', () => {
    expect(one(["'-ish", "'=x"], ['word', 'meaning'])).toMatchObject({ word: '-ish', meanings: ['=x'] });
  });
  test('tag: Anki tách theo khoảng trắng, còn lại theo dấu phẩy', () => {
    expect(one(['a', 'b', 'x y'], ['word', 'meaning', 'tags'], { html: false, anki: true }).tags).toBe('x, y');
    expect(one(['a', 'b', 'phrasal verb, x'], ['word', 'meaning', 'tags']).tags).toBe('phrasal verb, x');
  });
  test('chỉ giữ link http(s)', () => {
    for (const url of ['javascript:alert(1)', 'data:text/html,x']) expect(one(['a', 'b', url], ['word', 'meaning', 'source_url']).source_url).toBe('');
    expect(one(['a', 'b', 'https://a.b'], ['word', 'meaning', 'source_url']).source_url).toBe('https://a.b');
  });
  test('thiếu cột thì ô rỗng', () => {
    expect(one(['a'], ['word', 'meaning']).meanings).toEqual([]);
  });
});

test('headerMapping nhận tên cột quen thuộc', () => {
  expect(headerMapping(['Word', 'meaning', 'khác'])).toEqual(['word', 'meaning', 'skip']);
  expect(headerMapping(['Từ', 'Nghĩa'])).toEqual(['word', 'meaning']);
  expect(headerMapping(['bank', 'bờ'])).toBeNull();
});

describe('xuất', () => {
  test('CSV: BOM, header, chống công thức', () => {
    const out = toCsvFile([card({ word: '=cmd', meaning_vi: '["-x"]' })]);
    expect(out.startsWith('﻿"word","meaning","ipa","example","source_sentence","sentence_vi","source_url","tags"\r\n')).toBe(true);
    expect(out).toContain('"\'=cmd","\'-x"');
  });
  test('CSV xuất rồi nhập lại ra cùng dữ liệu', () => {
    const s = readSource(toCsvFile([card()]));
    const [head, ...rows] = parseTable(s.body, s.delimiter);
    expect(toImportRows(rows, headerMapping(head.cells)!, s)[0]).toMatchObject({ word: 'bank', meanings: ['bờ sông', 'ngân hàng'], ipa: '/bæŋk/', example: 'On the bank.',
      source_sentence: 'He sat, "quietly".', sentence_vi: 'Anh ấy ngồi.', source_url: 'https://a.b/c', tags: 'river, phrasal verb' });
  });
  test('TSV cho Anki: header, escape HTML, <br>, tag', () => {
    const out = toAnkiFile([card({ example: 'a <b> & c\td' })]);
    expect(out.startsWith('#separator:tab\n#html:true\n#tags column:6\n')).toBe(true);
    expect(out).toContain('bank\tbờ sông<br>ngân hàng\t/bæŋk/\ta &lt;b&gt; &amp; c d\tHe sat, ');
    expect(out).toContain('river phrasal_verb');
  });
});
```

- [ ] **Step 2:** Run `npx vitest run test/transfer.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Viết `transfer.ts`.
  - Gỡ HTML khi `o.html` hoặc ô khớp `/<\/?(b|i|u|em|strong|div|span|p|br|ul|ol|li|font|img|a|table|tr|td)\b[^>]*>/i`: đổi `<br>` và thẻ đóng `div|p|li|tr` thành `\n`, rồi `new DOMParser().parseFromString(s, 'text/html').body.textContent`.
  - Tên cột nhận trong `headerMapping` (không phân biệt hoa thường): tên trong CSV xuất ra, cộng `từ, term, front` → word; `nghĩa, definition, back` → meaning; `phiên âm`; `ví dụ`; `câu gốc`; `dịch câu`; `link`; `tag`. Trả mapping khi có ít nhất một ô là word và một ô là meaning.
  - Mọi ô được `trim`. `#tags column` do trang xử lý bằng cách đặt mapping.
  - Anki: cột word, meaning, ipa, example, source_sentence, tags; dùng `writeTable(..., '\t', false)` và nối header bằng `\n`.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): clean imported rows and build export files`.

### Task 3: Ghi thẻ nhập vào kho

**Files:**
- Modify: `web/src/lib/store.ts` (thêm vào object của `createStore`)
- Test: `web/test/store.test.ts`

**Interfaces — Consumes:** `ImportRow`, `MAX_ROWS` (Task 2).

**Interfaces — Produces:**
```ts
export type OnDuplicate = 'skip' | 'merge' | 'new';
export interface ImportReport { created: number; merged: number; skipped: number; errors: { line: number; reason: string }[] }
importCards(rows: ImportRow[], o: { deckId: string; onDuplicate: OnDuplicate }): Promise<ImportReport>
```

- [ ] **Step 1: Viết test** (dùng helper sẵn có của `store.test.ts`; `row(word, meanings, over)` tạo `ImportRow`)

| Tên test | Khẳng định |
| --- | --- |
| tạo thẻ mới | `lemma` viết thường, `meaning_source === 'import'`, có `reviewStates` `reps === 0`, outbox có `cards` và `review_states`; report `created: 1` |
| skip | thẻ cũ `Bank`, nhập `bank` → `skipped: 1`, không thêm thẻ |
| merge | cũ `["bờ sông"]`, nhập `['Bờ sông','ngân hàng']` → `["bờ sông","ngân hàng"]`, ô khác giữ nguyên, `updated_at` lớn hơn, `merged: 1` |
| merge không có gì mới | `skipped: 1`, thẻ không đổi |
| merge nhiều thẻ trùng | ghép vào thẻ có `updated_at` lớn nhất |
| new | hai thẻ cùng `bank` |
| trùng trong cùng file | hai dòng `bank`, `skip` → `created: 1, skipped: 1` |
| thẻ đã xoá mềm | không tính là trùng |
| dòng lỗi | dòng 2 nghĩa rỗng, dòng 3 từ dài 65 ký tự → `errors` có `line` 2 và 3, `reason` là chuỗi của `validateCard`; dòng 1 vẫn nhập |
| quá giới hạn | 1001 dòng → reject `/1\.000 dòng/`, DB không đổi |
| bộ không tồn tại | reject `/bộ thẻ/`, DB không đổi |

- [ ] **Step 2:** Run `npx vitest run test/store.test.ts`. Expected: FAIL, `importCards is not a function`.
- [ ] **Step 3:** Viết `importCards`: một transaction `all`; đọc thẻ chưa xoá một lần, dựng map theo `word` và `lemma` viết thường, cập nhật map sau mỗi thẻ tạo/ghép; dùng `validateCard`, `writeCard`, `bump`, `enqueue`. Tách phần tạo `ReviewState` mới của `createCard` thành hàm dùng chung. `meaning_vi = JSON.stringify(meanings)`; meaning mới so trùng không phân biệt hoa thường.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5:** Commit `feat(web): bulk card import with duplicate handling`.

### Task 4: Trang Nhập và xuất

**Files:**
- Create: `web/src/pages/Import.tsx`
- Modify: `web/src/App.tsx` (route `/import`), `web/src/pages/Cards.tsx` (link "Nhập và xuất" cạnh "Bộ thẻ và tag"), `web/src/styles.css` (bảng xem trước cuộn ngang), `AGENTS.md`, `docs/frd.md`, `docs/screens.md`, spec (đổi trạng thái thành "đã duyệt")
- Test: `web/test/import.test.tsx`

**Interfaces — Consumes:** mọi thứ ở Task 1–3; `State`, `useLive`, `renderAt`, `makeServices`, `seedDeck`.

**Interfaces — Produces:**
```ts
export function ImportPage(p: { store: Store; download?(name: string, content: string): void }): JSX.Element
```
`download` mặc định: `Blob` + `URL.createObjectURL` + `<a download>`. Tên file `the.csv`, `the-anki.txt`.

Nhãn cố định: ô chọn "Chọn file", ô dán "Hoặc dán vào đây", "Dấu phân cách", "Dòng đầu là tiêu đề", "Cột N", "Bộ đích", "Từ trùng" (radio "Bỏ qua", "Thêm nghĩa vào thẻ cũ", "Tạo thẻ mới"), nút "Nhập", "Bộ cần xuất", "Tải CSV", "Tải TSV cho Anki". Báo cáo: "Tạo mới N, thêm nghĩa N, bỏ qua N" và mỗi lỗi "Dòng N: lý do".

- [ ] **Step 1: Viết test**

| Tên test | Khẳng định |
| --- | --- |
| dán kiểu Quizlet rồi nhập | dán `bank\tbờ sông`, xem trước có hai ô, bấm Nhập → 1 thẻ ở bộ "Chung", hiện "Tạo mới 1" |
| chọn file Anki | upload file có `#separator:tab`, `#tags column:3` → cột 3 tự là Tag |
| dòng tiêu đề | dán CSV có `word,meaning` → ô tiêu đề tự bật, không tạo thẻ "word" |
| thiếu cột Nghĩa | đổi cột 2 thành "Bỏ qua" → nút Nhập bị khoá, có câu nhắc |
| lỗi đọc | `"abc` → `role="alert"` chứa "dòng 1", không có nút Nhập bật |
| không phải UTF-8 | upload byte UTF-16LE `FF FE 62 00` → alert "UTF-8", ô dán vẫn rỗng |
| file quá lớn | file hơn `MAX_BYTES` → alert "2 MB" |
| bấm hai lần | `dblClick` Nhập → đúng 1 thẻ với "Tạo thẻ mới" |
| xuất | bấm "Tải CSV" → `download` nhận `'the.csv'` và nội dung có từ của bộ đã chọn, không có từ bộ khác |
| không có thẻ | hai nút tải bị khoá, hiện "Chưa có thẻ để xuất" |
| link | màn Thẻ có link "Nhập và xuất" tới `/import` |

- [ ] **Step 2:** Run `npx vitest run test/import.test.tsx`. Expected: FAIL.
- [ ] **Step 3:** Viết trang. Đọc file bằng `new TextDecoder('utf-8', { fatal: true })` trên `file.arrayBuffer()`; lỗi → "File không phải UTF-8. Hãy lưu lại dạng UTF-8." Kích thước kiểm trước khi đọc, chữ dán cũng kiểm. Khoá nút Nhập khi đang chạy (cờ `useRef`). Phần xuất bọc trong `State` (tải, lỗi), đọc thẻ bằng `store.listCards({ deckId })`. Xem trước 5 dòng sau `toImportRows`.
- [ ] **Step 4:** Chạy lại. Expected: PASS.
- [ ] **Step 5:** Docs: `AGENTS.md` mục 5 thêm "nhập/xuất (FR-15) trên web, duyệt 17/12/2026" vào dòng ngoại lệ; `docs/frd.md` "Đã chốt thêm" ghi cùng nội dung; `docs/screens.md` A8 bổ sung: dán text, TSV, ba cách xử lý trùng, giới hạn 1.000 dòng và 2 MB.
- [ ] **Step 6:** Run `npm run typecheck`, `npm test`, `npm run build`. Expected: cả ba không lỗi.
- [ ] **Step 7:** Mở `npm run dev`, kiểm trong trình duyệt: dán, chọn file, tải hai định dạng, khổ hẹp và chế độ tối. Trang cần đăng nhập Google; không đăng nhập được thì ghi rõ là chưa kiểm.
- [ ] **Step 8:** Commit `feat(web): import and export page (FR-15)`.

## Chủ dự án kiểm tay (chưa qua thì chưa tính là xong FR-15)

- Nhập một file xuất từ Anki ("Notes in Plain Text") và một đoạn copy từ Quizlet.
- Mở `the.csv` bằng Excel; nhập `the-anki.txt` vào Anki.
