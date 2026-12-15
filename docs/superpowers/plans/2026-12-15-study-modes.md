# Ba kiểu học trên web (Gõ từ, Trắc nghiệm, Nghe) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Web học được thêm ba kiểu Gõ từ, Trắc nghiệm, Nghe, chấm vào cùng lịch FSRS như Lật thẻ.

**Architecture:** `Review.tsx` giữ phiên chung (hàng đợi, lưu, đáp án, kết quả, lỗi). Mỗi kiểu chỉ có một component mặt hỏi, báo lên `onAnswer(correct)`. Logic so đáp án và chọn đáp án nhiễu là hàm thuần trong `lib/answer.ts`.

**Tech Stack:** React 19, React Router 8, Dexie, ts-fsrs, Vitest + Testing Library (happy-dom). Không thêm dependency.

**Spec:** `docs/superpowers/specs/2026-12-15-study-modes-design.md`. Luật repo: `AGENTS.md`.

## Global Constraints

- Chỉ sửa `web/` và docs. Không đổi API, schema D1, schema Dexie. Không thêm dependency.
- Đúng = rating 3, sai = rating 1. `review_logs.mode` là `flip`, `type`, `choice`, `listen`.
- Hàng đợi trống: luyện toàn bộ thẻ, không ghi `review_state`, `review_log`.
- Một câu chỉ chấm một lần; kết quả lưu ngay khi trả lời.
- Giao diện tiếng Việt, sáng/tối; đúng/sai phải có cả màu và biểu tượng.
- Nội dung thẻ chỉ hiện dạng text, không `innerHTML`.
- Test cũ của Lật thẻ giữ nguyên và xanh.
- Lệnh chạy trong `web/`: `npm run typecheck`, `npm test`, `npm run build`.
- Làm trên nhánh `study-modes`. Hỏi chủ dự án trước khi commit (một lần khi bắt đầu: có được commit theo từng task không), push, deploy. Commit message không có `Co-Authored-By`.

## Review Focus

- Trong Gõ từ, phím R hoặc nút loa trước khi trả lời không được đọc từ cần đoán (Task 2).
- Giữ phím Enter không được chấm rồi nhảy luôn sang câu sau; Enter khi bộ gõ đang ghép chữ (`isComposing`) không chấm (Task 2).
- Dấu nháy cong `’` trong thẻ phải khớp `'` gõ từ bàn phím (Task 1).
- "Ôn lại từ đã quên" đưa chỉ số về 0: câu đầu vẫn trả lời được, không bị chặn chấm trùng cũ (Task 2).
- Đổi từ `/review/type` sang `/review/choice` không mang theo hàng đợi và kết quả cũ (Task 2).

## File Structure

```text
web/src/lib/answer.ts                  mới: so đáp án, tô lỗi, đáp án nhiễu
web/src/lib/store.ts                   recordReview nhận mode
web/src/lib/study.ts                   TodayPlan.choiceReady
web/src/lib/speech.ts                  canSpeak
web/src/types.ts                       type Mode
web/src/pages/Review.tsx               phiên chung cho 4 kiểu
web/src/components/study/Typing.tsx    mặt hỏi Gõ từ và Nghe
web/src/components/study/Choice.tsx    mặt hỏi Trắc nghiệm
web/src/pages/Today.tsx                ba nút vào ba kiểu
web/src/App.tsx, styles.css            route, kiểu dáng
web/test/answer.test.ts, modes.test.tsx  mới
```

Mặt hỏi Lật thẻ ở lại trong `Review.tsx`: nó dính với bốn nút chấm, tách ra không lợi gì.

---

### Task 1: Hàm so đáp án và ghi `mode`

**Files:** Create `web/src/lib/answer.ts`, `web/test/answer.test.ts`. Modify `web/src/types.ts`, `web/src/lib/store.ts:54-69`, `web/src/lib/study.ts`. Test `web/test/today.test.tsx`, `web/test/study.test.ts`.

**Interfaces — Produces:**

```ts
// types.ts
export type Mode = 'flip' | 'type' | 'choice' | 'listen';
// answer.ts
export function isCorrect(typed: string, card: { word: string; lemma: string }): boolean;
export interface Mark { ch: string; ok: boolean }
export function diffChars(typed: string, target: string): { typed: Mark[]; target: Mark[] };
export function primaryMeaning(card: { meaning_vi: string }): string; // '' nếu không có
export function distinctMeanings(cards: { meaning_vi: string }[]): number;
export function shuffle<T>(items: T[], random?: () => number): T[];  // trả mảng mới
export function choiceOptions(card: Card, pool: Card[], random?: () => number): string[];
// store.ts
recordReview(cardId: string, rating: Rating, mode: Mode = 'flip'): Promise<boolean>
// study.ts
TodayPlan.choiceReady: boolean   // distinctMeanings(mọi thẻ chưa xoá) >= 4
```

- [ ] **Step 1: Viết test** trong `answer.test.ts`

```ts
const bank = { word: 'Bank', lemma: 'bank' };
test('bỏ qua hoa thường và khoảng trắng thừa', () => {
  expect(isCorrect('  bank ', bank)).toBe(true);
  expect(isCorrect('give   up', { word: 'give up', lemma: 'give up' })).toBe(true);
  expect(isCorrect('', bank)).toBe(false);
});
test('nhận cả word và lemma', () => {
  const went = { word: 'went', lemma: 'go' };
  expect(isCorrect('went', went)).toBe(true);
  expect(isCorrect('go', went)).toBe(true);
  expect(isCorrect('gone', went)).toBe(false);
});
test('dấu nháy cong khớp nháy thẳng', () => {
  expect(isCorrect("don't", { word: 'don’t', lemma: 'don’t' })).toBe(true);
});
test('thiếu một chữ chỉ đánh dấu chữ đó', () => {
  const d = diffChars('bnk', 'bank');
  expect(d.typed.every((m) => m.ok)).toBe(true);
  expect(d.target.filter((m) => !m.ok).map((m) => m.ch)).toEqual(['a']);
});
test('đáp án: đúng 1 nghĩa đúng, tối đa 3 nhiễu, không trùng, không lấy nghĩa khác của thẻ đang hỏi', () => {
  // card: ["bờ sông","ngân hàng"]; pool: ["ngân hàng"], ["mèo"], ["Mèo "], ["chó"], ["cá"], ["chim"], []
  const out = choiceOptions(card, pool);
  expect(out).toHaveLength(4);
  expect(out).toContain('bờ sông');
  expect(out).not.toContain('ngân hàng');
  expect(new Set(out.map((m) => m.trim().toLowerCase())).size).toBe(4);
});
test('distinctMeanings bỏ thẻ không nghĩa và nghĩa trùng', () => {
  // ["a"], ["A "], ["b"], [] -> 2
});
```

Thêm vào `today.test.tsx` (describe `recordReview`): `recordReview('a', 1, 'listen')` thì log có `mode: 'listen'`, dòng outbox `review_logs` cũng vậy. Thêm vào `study.test.ts`: 3 nghĩa khác nhau thì `choiceReady` false, 4 thì true, thẻ đã xoá không tính.

- [ ] **Step 2:** `npm test -- answer today study` → FAIL (chưa có `../src/lib/answer`).
- [ ] **Step 3: Cài đặt** theo Interfaces. Chuẩn hoá: `normalize('NFC')`, đổi `’ ‘` thành `'`, gộp khoảng trắng, trim, lowercase. `diffChars` dùng chuỗi con chung dài nhất trên chuỗi đã chuẩn hoá. So nghĩa trùng sau trim + lowercase.
- [ ] **Step 4:** `npm test -- answer today study` và `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(web): answer checking and study mode on review logs`

---

### Task 2: Phiên chung và Gõ từ

**Files:** Modify `web/src/pages/Review.tsx`, `web/src/App.tsx`, `web/src/styles.css`. Create `web/src/components/study/Typing.tsx`, `web/test/modes.test.tsx`.

**Interfaces:**
- Consumes: mọi thứ ở Task 1.
- Produces:

```ts
Review(props: { db; store; speak; now; mode?: Mode /* 'flip' */ })
Typing(props: { card: Card; listen: boolean; verdict: boolean | null; speak(text: string): void; onAnswer(correct: boolean): void })
// ô nhập: aria-label "Từ tiếng Anh"; nút "Kiểm tra" (submit), "Không biết"
// Review hiện sau khi trả lời: role="status" "✓ Đúng" | "✗ Sai", khối đáp án, nút "Tiếp"
```

Route: `/review` (Lật thẻ) và `/review/:mode` với `mode` trong `type | choice | listen`; giá trị khác thì `<Navigate to="/" replace />`. Đặt `key={mode}` cho `Review`.

Luật phiên khi `mode !== 'flip'`:
- Hàng đợi = `todayPlan(...).queue` bỏ thẻ không có nghĩa (`type`, `choice`). Rỗng thì `shuffle` mọi thẻ chưa xoá (cùng bộ lọc), hiện "Luyện tập, không đổi lịch ôn", không gọi `recordReview`. Không có thẻ nào: "Chưa có thẻ để luyện" và link Về Hôm nay.
- `onAnswer(correct)`: chặn chấm trùng như `rate`; gọi `recordReview(id, correct ? 3 : 1, mode)` trừ khi đang luyện; trả `false` (thẻ đã xoá) thì sang thẻ kế; lỗi thì giữ câu hỏi và hiện "Không lưu được kết quả, thử lại.".
- "Ôn lại từ đã quên": cùng kiểu, không ghi, giữ tổng kết của lượt đầu, đặt lại chốt chấm trùng. Luyện toàn bộ thì vẫn cộng vào tổng kết.
- Phím: Space và 1–4 chỉ cho `flip`. R không đọc khi `mode === 'type'` và chưa trả lời.
- Khối đáp án: từ, phiên âm, nút "Nghe", các nghĩa, câu gốc, `sentence_vi`. `Typing` tự hiện phần tô lỗi từ `diffChars(typed, card.word)` khi sai.
- Câu hỏi Gõ từ: mọi nghĩa; câu gốc đã che cả `word` và `lemma` bằng `blank`. Không phiên âm.
- Ô nhập: `autoFocus`, `autoComplete="off"`, `autoCorrect="off"`, `autoCapitalize="none"`, `spellCheck={false}`, khoá sau khi trả lời. Ô trống hoặc `isComposing` thì Enter không chấm. Nút "Tiếp" `autoFocus`, `preventDefault` khi `keydown.repeat`.

- [ ] **Step 1: Viết test** `modes.test.tsx` (hàm `card`, `show(mode)` làm theo `review.page.test.tsx`; `show` render `<Review mode={mode} …/>`)

| Test | Kiểm |
| --- | --- |
| mặt hỏi Gõ từ | thấy `nghĩa bank`, `The ___ is here.`; không thấy `bank`, `/bank/`, không có nút `Nghe` |
| đúng rồi sai | 2 thẻ đến hạn: gõ `  ONE ` thấy `✓ Đúng`, bấm Tiếp; gõ `tvo` thấy `✗ Sai`, `two`; `record` nhận `('one',3,'type')`, `('two',1,'type')`; Kết quả "đúng 50%" |
| Không biết | ghi rating 1 |
| chấm trùng | submit form hai lần liền: `record` gọi 1 lần |
| giữ Enter | `keyDown` trên nút Tiếp với `repeat: true` trả `false` (đã preventDefault) |
| isComposing / ô trống | `keyDown Enter {isComposing: true}` và submit ô trống: không gọi `record` |
| R trước khi trả lời | `speak` không được gọi; sau khi trả lời thì gọi `speak('one')` |
| lưu lỗi | `recordReview` reject lần đầu: thấy `role=alert`, chưa có nút Tiếp; gửi lại thì được |
| luyện toàn bộ | chỉ có thẻ chưa đến hạn: thấy "Luyện tập, không đổi lịch ôn"; trả lời xong `reviewLogs.count() === 0`, `reviewStates` không đổi; Kết quả đếm 1 thẻ |
| ôn lại từ đã quên | sai một thẻ, bấm ôn lại: trả lời được câu đầu, `record` không tăng, tổng kết giữ nguyên |
| thẻ bị xoá | `deleteCards` trước khi trả lời: sang thẻ kế, không log |
| HTML trong thẻ | không sinh `<img>` |
| route | render `AppRoutes` tại `/review/xyz` thấy màn Hôm nay (theo cách `app.test.tsx` làm) |
| đổi kiểu | ở `/review/type` trả lời một câu, điều hướng `/review/choice`: tiến độ về `1 / n` |

- [ ] **Step 2:** `npm test -- modes` → FAIL.
- [ ] **Step 3: Cài đặt** `Typing.tsx` (form, state ô nhập; `key={index}` để tự xoá), sửa `Review.tsx`, route trong `App.tsx`, CSS `.mark-bad` (nền `--danger`, gạch chân), `.verdict-ok`, `.verdict-bad`.
- [ ] **Step 4:** `npm test` và `npm run typecheck` → PASS, gồm test cũ của Lật thẻ.
- [ ] **Step 5: Commit** `feat(web): typing study mode`

---

### Task 3: Trắc nghiệm

**Files:** Create `web/src/components/study/Choice.tsx`. Modify `Review.tsx`, `styles.css`. Test `modes.test.tsx`.

**Interfaces:**
- Consumes: `choiceOptions`, `primaryMeaning`, `distinctMeanings`, khung phiên Task 2.
- Produces: `Choice(props: { card: Card; pool: Card[]; verdict: boolean | null; speak(text: string): void; onAnswer(correct: boolean): void })`. Đáp án là 4 `button` tên `"1. <nghĩa>"` … ; sau khi chấm thêm `✓` vào đáp án đúng, `✗` vào đáp án chọn sai.

- [ ] **Step 1: Viết test**
  - 3 nghĩa khác nhau, mở thẳng kiểu `choice`: thấy "Cần ít nhất 4 thẻ có nghĩa khác nhau", không có đáp án.
  - 4 thẻ: thấy từ, phiên âm, đúng 4 đáp án; chỉ một đáp án là nghĩa của thẻ đang hỏi.
  - Bấm đáp án đúng: `record` nhận `(id, 3, 'choice')`; đáp án đó có `✓`.
  - Bấm đáp án sai: rating 1, đáp án chọn có `✗`, đáp án đúng có `✓`, các nút bị khoá.
  - Phím `2` chọn đáp án thứ hai; phím `2` với `repeat` hoặc `ctrlKey` không làm gì; bấm hai đáp án liền chỉ ghi một lượt.
  - Sau khi chấm, render lại không đổi thứ tự đáp án.
- [ ] **Step 2:** `npm test -- modes` → FAIL.
- [ ] **Step 3: Cài đặt.** Đáp án tính một lần cho mỗi câu (`useState(() => choiceOptions(card, pool))`, `key={index}`). `pool` nạp cùng lúc với hàng đợi.
- [ ] **Step 4:** `npm test`, `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(web): multiple choice study mode`

---

### Task 4: Nghe

**Files:** Modify `Typing.tsx`, `Review.tsx`, `lib/speech.ts`. Test `modes.test.tsx`.

**Interfaces — Produces:** `export const canSpeak = (): boolean` trong `speech.ts`.

- [ ] **Step 1: Viết test** (`vi.stubGlobal('speechSynthesis', { getVoices: () => [], speak: vi.fn(), cancel: vi.fn() })`)
  - Vào câu: `speak('one')` được gọi; trên màn không có `one`, `/one/`, `nghĩa one`, câu gốc.
  - Nút "Nghe lại" và phím R ngoài ô nhập đọc lại; `r` gõ trong ô nhập không đọc.
  - Sang câu kế thì đọc từ kế.
  - Gõ đúng: `record` nhận `('one', 3, 'listen')`, hiện từ và nghĩa.
  - `speechSynthesis` là `undefined`: thấy "Trình duyệt này không đọc được giọng nói.", không có ô nhập.
- [ ] **Step 2:** `npm test -- modes` → FAIL.
- [ ] **Step 3: Cài đặt.** `listen` thì ẩn nghĩa và câu gốc, đọc trong `useEffect` theo `[card.id]`.
- [ ] **Step 4:** `npm test`, `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(web): listening study mode`

---

### Task 5: Màn Hôm nay, docs, kiểm tra cuối

**Files:** Modify `web/src/pages/Today.tsx`, `styles.css`, `docs/screens.md`, `docs/frd.md`, `AGENTS.md`. Test `web/test/today.test.tsx:55`, `web/test/ux.test.tsx:44-50`.

**Interfaces — Consumes:** `TodayPlan.choiceReady`, `canSpeak`, route Task 2.

- [ ] **Step 1: Sửa hai test "sắp có" thành yêu cầu mới**
  - Có link `Gõ từ` → `/review/type`, `Trắc nghiệm` → `/review/choice`, `Nghe` → `/review/listen`; không còn chữ "sắp có".
  - `choiceReady` false: `Trắc nghiệm` là nút bị khoá, thấy "Cần ít nhất 4 thẻ có nghĩa khác nhau".
  - `canSpeak()` false: `Nghe` bị khoá, thấy "Trình duyệt này không đọc được giọng nói."
  - Đã ôn xong: ba link vẫn còn, dưới nhãn "Luyện tập (không đổi lịch)".
- [ ] **Step 2:** `npm test -- today ux` → FAIL.
- [ ] **Step 3: Cài đặt** ba ô chọn trong `Today.tsx` (`.modes`: lưới 3 cột, không tràn ở 360 px).
- [ ] **Step 4: Sửa docs**
  - `docs/screens.md` A2: bỏ quy tắc "sắp có", vẽ ba nút. A3: thêm luyện tập khi hết hàng đợi, không đổi lịch; chấp nhận `lemma`; Gõ từ hiện câu che từ.
  - `docs/frd.md`: ghi giá trị `mode` ở bảng `review_logs`; kế hoạch ghi Gõ từ, Trắc nghiệm trên web làm sớm ngày 15/12/2026.
  - `AGENTS.md` mục 5: cùng ghi chú đó. Giai đoạn hiện tại giữ nguyên 2.
- [ ] **Step 5:** `npm run typecheck`, `npm test`, `npm run build` → tất cả PASS.
- [ ] **Step 6: Thử tay** (`npm run dev`) theo mục "Nghiệm thu" của spec, ở 375 px và 1200 px, sáng và tối; nghe thật bằng loa. Ghi rõ mục nào không thử được (đăng nhập cần người dùng làm).
- [ ] **Step 7: Commit** `feat(web): study modes on the today screen, update docs`
