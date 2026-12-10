# Giai đoạn 2B: Ôn tập trên web và deploy — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mở web mỗi ngày, bấm một lần là ôn được các thẻ đến hạn bằng lật thẻ, lịch ôn tự tính bằng FSRS và đồng bộ lên server; web có địa chỉ công khai.

**Architecture:** Logic lịch và hàng đợi là hàm thuần trong `web/src/lib/` (`schedule.ts`, `study.ts`), đọc từ IndexedDB đã có ở 2A. Mỗi lần chấm ghi ngay `review_state` và `review_log` vào kho cục bộ kèm `outbox`, bộ đồng bộ sẵn có đẩy lên. Web build ra file tĩnh, host bằng Cloudflare Workers static assets.

**Tech Stack:** như 2A, thêm `ts-fsrs`.

**Spec:** `docs/frd.md` (FR-09, FR-12, FR-18, FR-19), `docs/screens.md` (A2, A3, A4, phần giọng đọc của A9). Nền đã có: `docs/superpowers/plans/2026-12-09-phase2a-web-foundation.md`. Luật repo: `AGENTS.md`.

## Global Constraints

- Từ lúc mở web đến thẻ đầu tiên chỉ cần một lần bấm.
- Chấm bốn mức Quên, Khó, Được, Dễ (rating 1 đến 4); bốn nút chỉ hiện sau khi lật thẻ.
- Phím tắt: Space lật, 1–4 chấm, R nghe lại. Phím kèm Ctrl, Alt, Meta hoặc giữ phím (repeat) không làm gì.
- Tối đa 20 thẻ mới mỗi ngày; thẻ đến hạn ôn lại không bị giới hạn.
- Chuỗi ngày học tính theo giờ thiết bị; một ngày được tính khi ôn ít nhất một thẻ.
- Thoát giữa chừng vẫn giữ kết quả các thẻ đã chấm.
- Màn có dữ liệu đủ 4 trạng thái: đang tải, trống, lỗi, bình thường.
- `review_logs` chỉ thêm, không sửa. Dòng gửi lên phải đúng kiểu API đòi: `due_at`, `reviewed_at`, `updated_at` là số nguyên mili giây; `mode` tối đa 16 ký tự.
- Giao diện tiếng Việt, sáng/tối theo hệ thống; lấy ý bố cục Quizlet (thẻ lớn ở giữa, chạm để lật, thanh tiến độ), màu và biểu tượng làm riêng.
- Chi phí 0 đồng. Hỏi chủ dự án trước khi: deploy web hoặc API, sửa `ALLOWED_ORIGINS`, commit. Commit message không có dòng `Co-Authored-By`.

## Quyết định tôi đã tự chọn (chủ dự án xem khi duyệt kế hoạch)

1. **FSRS tắt bước học ngắn trong ngày** (`enable_short_term: false`): khoảng cách nhỏ nhất là 1 ngày. Lý do: bước ngắn cần lưu thêm chỉ số bước, schema hiện không có cột đó, và thiếu nó thẻ sẽ lặp mãi ở bước đầu. Muốn ôn lại ngay thì dùng nút "Ôn lại từ đã quên".
2. **"Đến hạn hôm nay"** là `due_at` trước nửa đêm tối nay (giờ máy), để ôn một lần mỗi ngày là hết.
3. **Thứ tự trong phiên:** thẻ ôn lại trước (đến hạn lâu nhất trước), rồi thẻ mới (lưu lâu nhất trước).
4. **Thẻ mới đã học hôm nay** đếm từ `review_logs`: thẻ có lượt ôn đầu tiên rơi vào hôm nay. Nhờ vậy giới hạn 20 đúng cả khi ôn trên hai máy (sau khi đồng bộ).
5. **"Ôn lại từ đã quên" chỉ để luyện:** không đổi lịch, không ghi log.
6. **Ba kiểu Gõ từ, Trắc nghiệm, Nghe** hiện nhưng bị khoá với chữ "Sắp có" (giai đoạn 4).
7. **Giọng đọc** (Anh/Mỹ, tốc độ) lưu trong `localStorage` của từng máy, không đồng bộ.
8. **Host web bằng Workers static assets** (`flashcard-web`), miễn phí, cùng công cụ `wrangler` với API.

## Review Focus

- Bấm nút chấm hai lần thật nhanh, hoặc giữ phím 3: một thẻ chỉ được chấm một lần (Task 4).
- Thẻ bị xoá (đồng bộ từ máy khác) trong lúc đang ôn: phiên bỏ qua nó, không lỗi, không hồi sinh thẻ (Task 3, 4).
- Qua nửa đêm: giới hạn 20 thẻ mới và chuỗi ngày tính theo ngày địa phương mới (Task 2).
- Thẻ do extension tạo (`stability 0`, `reps 0`) và dòng cũ thiếu số liệu: FSRS không ra `NaN` hay ngày không hợp lệ (Task 1).
- Đồng hồ máy lùi so với `last_review_at`: lịch vẫn hợp lệ, `due_at` không ở quá khứ (Task 1).
- Gõ trong ô nhập hoặc nhấn Ctrl+1 để đổi tab: không bị tính là chấm thẻ (Task 4).
- Hơn 20 thẻ mới và hàng trăm thẻ đến hạn: số trên Hôm nay khớp số thẻ trong phiên (Task 2, 3).

---

## File Structure

```text
web/
  src/lib/schedule.ts       FSRS: trạng thái cũ + điểm -> trạng thái mới
  src/lib/study.ts          hàng đợi hôm nay, chuỗi ngày, lần đến hạn kế tiếp
  src/lib/store.ts          thêm recordReview
  src/lib/speech.ts         thêm cài đặt giọng và tốc độ
  src/pages/Today.tsx       A2 (viết lại)
  src/pages/Review.tsx      A3 và A4
  src/pages/Settings.tsx    thêm phần giọng đọc
  wrangler.jsonc            static assets
  test/schedule.test.ts, study.test.ts, review.page.test.tsx, today.test.tsx
```

---

### Task 1: Tính lịch bằng FSRS

**Files:**
- Create: `web/src/lib/schedule.ts`, `web/test/schedule.test.ts`
- Modify: `docs/frd.md` (ghi quyết định 1 và 2 vào mục Thuật toán lịch ôn)

**Interfaces:**
- Produces: `type Rating = 1 | 2 | 3 | 4`; `schedule(prev: ReviewState, rating: Rating, nowMs: number): ReviewState` — trả trạng thái mới (`state, due_at, last_review_at, stability, difficulty, reps, lapses, updated_at`; giữ `card_id`, `seq`).

- [ ] **Step 1: Viết test**
  - Thẻ mới (`reps 0`, `stability 0`, `last_review_at null`): với cả 4 điểm, kết quả có `reps 1`, `last_review_at = now`, `due_at > now`, mọi số hữu hạn, `due_at` và `updated_at` là số nguyên.
  - Khoảng cách: `due(4) > due(3) >= due(2) >= due(1)`; `due(1) - now >= 1 ngày`.
  - Ôn đúng hạn liên tiếp với điểm 3: khoảng cách mỗi lần dài hơn lần trước.
  - Quên (1) một thẻ đã ôn: `lapses` tăng 1, khoảng cách ngắn hơn lần trước.
  - Đồng hồ lùi (`now < last_review_at`): không ném lỗi, mọi số hữu hạn, `due_at > now`.
  - Dòng thiếu số liệu (`reps 3`, `stability 0`, `difficulty 0`): kết quả hợp lệ, không `NaN`.
  - Hàm không sửa đối tượng đầu vào.
- [ ] **Step 2:** `cd web && npm test` → FAIL.
- [ ] **Step 3:** `npm i ts-fsrs`. Dùng `fsrs(generatorParameters({ enable_short_term: false, enable_fuzz: false }))`; chuyển `ReviewState` sang `Card` của thư viện và ngược lại; `stability <= 0` thì coi là thẻ mới cho phần tính nhưng vẫn cộng dồn `reps`, `lapses`; thời điểm tính là `max(nowMs, last_review_at)`. Kiểm tên trường đúng với bản cài.
- [ ] **Step 4:** PASS.
- [ ] **Step 5:** Ghi quyết định vào FRD. Hỏi, rồi commit `feat(web): fsrs scheduling`.

### Task 2: Hàng đợi hôm nay và chuỗi ngày

**Files:**
- Create: `web/src/lib/study.ts`, `web/test/study.test.ts`

**Interfaces:**
- Consumes: `Db`.
- Produces:
  - `NEW_PER_DAY = 20`
  - `todayPlan(db: Db, nowMs: number): Promise<{ queue: string[]; reviews: number; fresh: number; totalCards: number; byDeck: { deckId: string; name: string; count: number }[]; nextDueAt: number | null; streak: number }>` — `queue` là `card_id` theo quyết định 3
  - `streakDays(reviewedAt: number[], nowMs: number): number`

- [ ] **Step 1: Viết test** (đặt giờ bằng `new Date(y, m, d, h)` để đúng giờ địa phương)
  - Thẻ ôn lại: lấy mọi thẻ `reps > 0` có `due_at` trước nửa đêm tối nay, kể cả hàng trăm thẻ; thẻ đến hạn ngày mai không lấy.
  - Thẻ mới: tối đa 20, cũ nhất trước; đã học 5 thẻ mới hôm nay thì còn 15; đã học 20 thì 0; thẻ mới học hôm qua không tính vào hôm nay.
  - Qua nửa đêm (`now` sang ngày mới) giới hạn lại là 20.
  - Thẻ đã xoá mềm không vào hàng đợi; `review_state` không có thẻ bị bỏ qua.
  - Thứ tự: ôn lại (đến hạn lâu nhất trước) rồi mới.
  - `byDeck` cộng lại bằng độ dài `queue`; `totalCards` đếm thẻ chưa xoá.
  - `nextDueAt`: lần đến hạn sớm nhất sau hôm nay; `null` khi không có.
  - `streakDays`: không có log → 0; chỉ hôm nay → 1; hôm nay, hôm qua, hôm kia → 3; hôm qua và hôm kia nhưng hôm nay chưa ôn → 2; cách một ngày thì đứt; nhiều log một ngày tính một.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt; "ngày" là `new Date(ms)` theo giờ máy, không dùng UTC. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): daily queue and streak`.

### Task 3: Ghi kết quả ôn và màn Hôm nay (A2)

**Files:**
- Modify: `web/src/lib/store.ts`, `web/src/pages/Today.tsx`, `web/src/App.tsx`, `web/test/shell.test.tsx` (bỏ hai test của khung cũ)
- Create: `web/test/today.test.tsx`

**Interfaces:**
- Consumes: `schedule`, `todayPlan`, `useLive`, `State`.
- Produces:
  - `store.recordReview(cardId: string, rating: Rating): Promise<boolean>` — trong một giao dịch: bỏ qua (trả `false`) nếu thẻ không còn hoặc đã xoá; ghi `review_state` mới (`updated_at` lớn hơn bản cũ), thêm `review_log` (`mode: 'flip'`), đặt cả hai vào `outbox`
  - `Today(props: { db: Db; now(): number })`

- [ ] **Step 1: Viết test**
  - `recordReview` ghi đúng hai dòng `outbox` (`review_states`, `review_logs`), `reps` tăng, log có `rating` và `reviewed_at`; thẻ đã xoá hoặc không tồn tại → `false`, không ghi gì; thẻ chưa có `review_state` thì tạo mới.
  - Hôm nay bình thường: số thẻ đến hạn bằng `queue.length`, nút "Bắt đầu ôn" dẫn tới `/review`, chuỗi ngày, danh sách theo bộ, ba kiểu khác bị khoá kèm "Sắp có".
  - Chưa có thẻ nào: hướng dẫn cài extension hoặc thêm thẻ tay.
  - Xong hết: "Đã ôn xong hôm nay" kèm giờ thẻ kế tiếp đến hạn.
  - Chuỗi ngày hiện cả khi là 0.
  - Lỗi đọc dữ liệu: trạng thái lỗi và nút Thử lại.
  - Đồng hồ giả nhảy qua thời điểm đến hạn: số trên màn tự cập nhật trong vòng 60 giây.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt (dùng `useLive`, thêm một nhịp 60 giây vào `deps`). **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): record reviews and today screen`.

### Task 4: Phiên ôn (A3) và kết quả (A4)

**Files:**
- Create: `web/src/pages/Review.tsx`, `web/test/review.page.test.tsx`
- Modify: `web/src/App.tsx` (route `/review`), `web/src/styles.css`

**Interfaces:**
- Consumes: `todayPlan`, `store.recordReview`, `store.getCard`, `speak`.
- Produces: `Review(props: { db: Db; store: Store; speak(text: string): void; now(): number })`.

- [ ] **Step 1: Viết test**
  - Mặt hỏi: từ, phiên âm, nút nghe, câu gốc với từ được thay bằng `___`; nghĩa chưa hiện; chưa có bốn nút chấm.
  - "Hiện đáp án" hoặc chạm vào thẻ hoặc Space: hiện các nghĩa, ví dụ và bốn nút; nút nghe câu ví dụ đọc đúng câu.
  - Bấm một nút: gọi `recordReview` đúng thẻ và rating, sang thẻ kế, tiến độ "n / tổng" tăng, thẻ mới lại ở mặt hỏi.
  - Bấm nút hai lần liên tiếp và `keydown` có `repeat: true`: chỉ một lần `recordReview` cho mỗi thẻ.
  - Phím: `1`–`4` chỉ có tác dụng sau khi lật; `r` đọc lại từ; `Ctrl+1`, `Alt+1`, và phím gõ trong ô nhập không làm gì.
  - Thẻ bị xoá giữa phiên: tự bỏ qua sang thẻ kế.
  - Nút ✕ về Hôm nay; các thẻ đã chấm vẫn được lưu.
  - Hết thẻ: màn kết quả có số thẻ đã ôn, tỉ lệ đúng (điểm 2–4 là đúng), danh sách từ đã quên, "Ôn lại từ đã quên" (chỉ hiện khi có) và "Về Hôm nay".
  - "Ôn lại từ đã quên": chạy lại đúng các thẻ đó, có nút "Tiếp" thay cho bốn nút chấm, **không** gọi `recordReview`.
  - Không có thẻ nào đến hạn khi mở `/review`: báo "Không có thẻ đến hạn" kèm liên kết về Hôm nay.
  - Nội dung thẻ chứa HTML hiện nguyên chữ.
  - Hàng đợi chốt lúc bắt đầu phiên: thẻ mới được thêm giữa chừng không làm đổi tổng số.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt; một cờ "đang ghi" chặn chấm trùng; che từ bằng so khớp không phân biệt hoa thường, không tìm thấy thì hiện nguyên câu. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): review session and results`.

### Task 5: Giọng đọc và tốc độ (A9)

**Files:**
- Modify: `web/src/lib/speech.ts`, `web/src/pages/Settings.tsx`, `web/test/settings.test.tsx`

**Interfaces:**
- Produces: `speechPrefs = { get(): { lang: 'en-US' | 'en-GB'; rate: number }; set(p): void }` lưu `localStorage`; `speak(text, o?)` dùng giá trị đã lưu khi không truyền `o`.

- [ ] **Step 1: Viết test:** mặc định `en-US`, tốc độ 1; giá trị hỏng trong `localStorage` về mặc định; tốc độ kẹp 0,5–1,5; `speak('x')` dùng giọng và tốc độ đã chọn; Cài đặt có chọn "Giọng Mỹ / Giọng Anh", thanh tốc độ, nút "Nghe thử".
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): voice settings`.

### Task 6: Deploy web và kiểm cổng giai đoạn 2

**Files:**
- Create: `web/wrangler.jsonc`
- Modify: `web/README.md`, `api/wrangler.jsonc` (`ALLOWED_ORIGINS`), `extension/config.json` (`webUrl`), `AGENTS.md` mục 9

Mỗi bước chạm tới Cloudflare hoặc Google phải được chủ dự án đồng ý.

- [ ] **Step 1:** `web/wrangler.jsonc`: `name: "flashcard-web"`, `compatibility_date`, `assets: { directory: "./dist" }`. `npm run typecheck`, `npm test`, `npm run build` sạch.
- [ ] **Step 2:** Hỏi, rồi `npx wrangler deploy` trong `web/`; ghi địa chỉ nhận được.
- [ ] **Step 3:** Chủ dự án thêm địa chỉ đó vào **Authorized JavaScript origins** của OAuth client.
- [ ] **Step 4:** Hỏi, rồi thêm địa chỉ vào `ALLOWED_ORIGINS` (giữ cả `http://localhost:5173`) và deploy API; kiểm preflight bằng `curl`.
- [ ] **Step 5:** Điền `webUrl` trong `extension/config.json`, `npm run build`; chủ dự án bấm tải lại extension.
- [ ] **Step 6:** Kiểm tay trên địa chỉ thật, ghi vào README:
  1. Đăng nhập, thấy số thẻ đến hạn, một lần bấm tới thẻ đầu tiên.
  2. Ôn hết phiên bằng chuột; một phiên khác bằng bàn phím.
  3. Sau khi ôn, mở trên máy hoặc cửa sổ ẩn danh khác: lịch ôn và chuỗi ngày khớp.
  4. Phát âm đọc được; đổi giọng Anh/Mỹ nghe khác.
  5. Menu extension có nút "Mở web để ôn" và mở đúng trang.
  6. Giao diện đúng trên điện thoại (trình duyệt) và máy tính, sáng và tối.
- [ ] **Step 7:** Ôn thật ít nhất hai ngày liên tiếp; chủ dự án xác nhận qua cổng. Ghi nhật ký giai đoạn 2 vào `AGENTS.md`, hỏi trước khi đổi "Giai đoạn hiện tại" sang 3.

---

## Cổng giai đoạn 2

- [ ] `npm run typecheck`, `npm test`, `npm run build` trong `web/` sạch; test của `api/` và `extension/` vẫn xanh.
- [ ] Ôn hằng ngày được trên web đã deploy (hai ngày liên tiếp, chuỗi ngày là 2).
- [ ] Sáu dòng kiểm tay ở Task 6 đạt.
