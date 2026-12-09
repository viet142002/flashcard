# Giai đoạn 2A: Web React — nền tảng, đồng bộ, quản lý thẻ — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mở web trên trình duyệt, đăng nhập Google, thấy các thẻ đã lưu từ extension, sửa, xoá, chuyển bộ và quản lý bộ, tag; mọi thay đổi đồng bộ hai chiều với API.

**Architecture:** React SPA tĩnh. Dữ liệu sống trong IndexedDB (Dexie) và UI đọc từ đó; mọi thay đổi ghi vào đó trước rồi xếp vào hàng đợi `outbox`, một bộ đồng bộ đẩy và kéo theo giao thức của API (lô tối đa 20, mốc `seq` của server). Logic thuần nằm ở `src/lib/`, test bằng Vitest và `fake-indexeddb`, giao diện test bằng Testing Library.

**Tech Stack:** React, TypeScript, Vite, `react-router` (HashRouter, để host file tĩnh không cần cấu hình), Dexie và `dexie-react-hooks`, Vitest, `@testing-library/react`, `fake-indexeddb`, `happy-dom`. CSS thuần với biến màu. Chọn bản mới nhất khi cài, ghi bản đã dùng vào `web/package.json`.

**Spec:** `docs/frd.md` (FR-01, FR-05, FR-08, FR-16 ngoài phạm vi, Đồng bộ offline, Bảo mật), `docs/screens.md` (A1, A5, A6, A7, A9 và Quy ước chung). API: `docs/superpowers/plans/2026-12-09-phase1a-api.md`. Luật repo: `AGENTS.md`.

## Global Constraints

- Giao diện tiếng Việt; sáng và tối theo hệ thống (`prefers-color-scheme`).
- Màn hình có dữ liệu đủ 4 trạng thái: đang tải, trống, lỗi, bình thường. Trạng thái trống (chưa có thẻ) khác trạng thái không có kết quả tìm kiếm.
- Xoá luôn hỏi lại; xoá một thẻ cho hoàn tác trong 5 giây. Xoá là xoá mềm (`deleted_at`).
- Web rộng từ 900 px dùng thanh bên; hẹp hơn dùng thanh dưới gồm Hôm nay, Thẻ, Cài đặt.
- Chữ từ API hay từ người dùng chỉ hiện qua React (escape mặc định); cấm `dangerouslySetInnerHTML`.
- Đồng bộ đúng luật của API: lô tối đa 20 mục; gửi **cả dòng** mỗi lần; `updated_at` mới hơn thắng; `review_logs` chỉ thêm; mốc pull là `seq` do server trả; `id` là UUID tạo ở client; bộ "Chung" không xoá được, không đổi `is_default`.
- Token phiên lưu ở `localStorage`; hết hạn (401) thì quay về màn đăng nhập. Không có khoá bí mật nào trong web; Google Client ID và địa chỉ API là cấu hình công khai.
- Giới hạn của API cần nhớ: `word` ≤ 64 ký tự, `meaning_vi` là chuỗi JSON mảng ≤ 2000 ký tự, `example`, `source_sentence` ≤ 2000, `source_url` ≤ 2048, `tags` ≤ 500, tên bộ ≤ 200.
- Lấy ý tưởng bố cục từ Quizlet; màu, tên, logo, biểu tượng làm riêng. Tên tạm thời của app: "Flashcard từ vựng".
- Hỏi chủ dự án trước khi: deploy, sửa `ALLOWED_ORIGINS` rồi deploy API, tạo tài nguyên Cloudflare, commit. Commit message không có dòng `Co-Authored-By`.

## Quyết định tôi đã tự chọn (chủ dự án xem khi duyệt kế hoạch)

1. **Kho cục bộ là IndexedDB qua Dexie**, không SQLite wasm: ít dependency, đủ cho vài chục nghìn thẻ. FRD đã ghi quyết định này.
2. **UI đọc từ IndexedDB, không đọc thẳng API.** Mở lại web là thấy thẻ ngay, kể cả khi mất mạng (chỉ đọc; sửa khi mất mạng vẫn được và đẩy lên sau).
3. **Hàng đợi `outbox` khoá theo `(table, id)`**: sửa một thẻ nhiều lần chỉ giữ bản mới nhất. Dòng nằm trong `outbox` thắng bản kéo về cho đến khi đẩy xong.
4. **Đăng nhập bằng Google Identity Services** (nút của Google trả ID token, gửi tới `POST /auth/google`). Cần thêm origin của web vào "Authorized JavaScript origins" của OAuth client.
5. **Đăng xuất xoá toàn bộ dữ liệu cục bộ** (riêng tư); nếu còn mục chưa đẩy lên thì hỏi lại trước.
6. **Đồng bộ chạy khi mở app, khi cửa sổ lấy lại tiêu điểm, khi có mạng lại, 60 giây một lần khi tab đang mở, và 1 giây sau mỗi thay đổi cục bộ.**
7. **Thêm thẻ tay chỉ gợi ý từ từ điển** (`POST /lookup` không kèm câu), không dùng AI, đúng FRD.
8. **Màn "Hôm nay" ở kế hoạch này chỉ là khung** hiện số thẻ đến hạn; phần ôn là của kế hoạch 2B.
9. **Mã dùng chung với extension được sao chép, không tách gói**: client API (~50 dòng) và kiểu dữ liệu. Tách gói chung khi có chỗ thứ ba dùng.

## Review Focus

- Mất mạng giữa lúc đẩy một lô: lô không bị mất, lần sau đẩy lại không tạo bản trùng (Task 4).
- Bản kéo về cũ hơn bản đang sửa dở chưa đẩy: không ghi đè (Task 4).
- Hai tab cùng mở và cùng đồng bộ: không đẩy trùng hai lần cùng lúc (Task 4).
- Từ hoặc nghĩa chứa `<img onerror=...>`: hiện nguyên chữ (Task 6, 7).
- Xoá bộ có thẻ: buộc chọn chuyển thẻ hoặc xoá cả thẻ; bộ "Chung" không có nút xoá (Task 8).
- Hoàn tác xoá sau 4,9 giây thành công, sau 5,1 giây không còn nút; hoàn tác ghi `updated_at` lớn hơn bản xoá (Task 6).
- Token hết hạn (401) khi đang đồng bộ: về đăng nhập, dữ liệu cục bộ chưa đẩy không bị xoá âm thầm (Task 4, 9).
- Pull nhiều trang (`more = true`) đọc hết, không lặp vô hạn (Task 4).
- Sửa thẻ rồi rời trang khi chưa lưu: hỏi lại (Task 7).

---

## File Structure

```text
web/
  package.json, tsconfig.json, vite.config.ts, index.html
  .env.example             VITE_API_BASE, VITE_GOOGLE_CLIENT_ID (công khai)
  src/
    main.tsx, App.tsx, styles.css
    config.ts              đọc biến môi trường
    types.ts               kiểu dùng chung
    lib/api.ts             client API
    lib/session.ts         token ở localStorage
    lib/db.ts              Dexie: bảng và kiểu
    lib/store.ts           đọc ghi thẻ, bộ, tag (kèm outbox)
    lib/sync.ts            đẩy, kéo, hẹn giờ
    lib/speech.ts          đọc từ bằng Web Speech API
    components/Shell.tsx   thanh bên và thanh dưới
    components/State.tsx   bốn trạng thái dùng chung
    components/Confirm.tsx hộp xác nhận
    pages/Login.tsx, Today.tsx, Cards.tsx, CardDetail.tsx, Decks.tsx, Settings.tsx
  test/*.test.ts(x)
```

Kiểu chung (`src/types.ts`):

```ts
export interface Deck { id: string; name: string; is_default: number; updated_at: number; deleted_at: number | null; seq: number }
export interface Card { id: string; deck_id: string; word: string; lemma: string; meaning_vi: string /* JSON mảng */; ipa: string; example: string;
  source_sentence: string; source_url: string; tags: string /* cách nhau bằng dấu phẩy */; meaning_source: string; updated_at: number; deleted_at: number | null; seq: number }
export interface ReviewState { card_id: string; state: number; due_at: number; last_review_at: number | null; stability: number; difficulty: number; reps: number; lapses: number; updated_at: number; seq: number }
export interface ReviewLog { id: string; card_id: string; rating: number; mode: string; reviewed_at: number; seq: number }
export type SyncTable = 'decks' | 'cards' | 'review_states' | 'review_logs';
export interface SyncItem { table: SyncTable; row: Record<string, unknown> }
export type ApiError = 'auth' | 'offline' | 'limit' | 'server';
export type Reply<T> = { ok: true; data: T } | { ok: false; error: ApiError };
```

---

### Task 1: Khung dự án và giao diện nền

**Files:**
- Create: `web/package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.env.example`, `.gitignore`, `src/main.tsx`, `src/App.tsx`, `src/config.ts`, `src/types.ts`, `src/styles.css`, `test/app.test.tsx`
- Modify: `AGENTS.md` mục 7 (lệnh thật của `web/`)

**Interfaces:**
- Produces: `App` (HashRouter, các route `/login`, `/`, `/cards`, `/cards/:id`, `/decks`, `/settings`, mỗi route là trang giữ chỗ); `config: { apiBase: string; googleClientId: string }`.

- [ ] **Step 1: Viết test** `app.test.tsx`: dựng `App` ở route `/settings` thấy chữ "Cài đặt"; route lạ hiện trang "Không tìm thấy" kèm liên kết về "Hôm nay".
- [ ] **Step 2:** `cd web && npm test` → FAIL (chưa có dự án).
- [ ] **Step 3:** `npm create vite` (mẫu React TypeScript), cài `react-router`, `dexie`, `dexie-react-hooks`, `vitest`, `@testing-library/react`, `@testing-library/jest-dom`, `fake-indexeddb`, `happy-dom`. Viết `styles.css` với biến màu sáng và tối, bố cục hai chế độ (thanh bên từ 900 px, thanh dưới khi hẹp hơn). `config.ts` đọc `import.meta.env.VITE_API_BASE` và `VITE_GOOGLE_CLIENT_ID`.
- [ ] **Step 4:** Test PASS; `npm run typecheck` và `npm run build` sạch.
- [ ] **Step 5:** Cập nhật `AGENTS.md` mục 7. Hỏi, rồi commit `feat(web): scaffold`.

### Task 2: Client API, phiên đăng nhập và màn A1

**Files:**
- Create: `web/src/lib/api.ts`, `web/src/lib/session.ts`, `web/src/pages/Login.tsx`, `web/test/api.test.ts`, `web/test/login.test.tsx`

**Interfaces:**
- Produces:
  - `createApi(o: { baseUrl: string; getToken(): string | null; fetch?: typeof fetch }): Api` với `login(idToken)`, `lookup(word, sentence?)`, `push(changes: SyncItem[])`, `pull(since: number)`, `summary()`, kiểu trả về `Reply<...>` (401 và 403 → `'auth'`, 429 → `'limit'`, 5xx và JSON hỏng → `'server'`, lỗi mạng → `'offline'`)
  - `session = { get(): string | null; set(token: string): void; clear(): void; onChange(fn: () => void): () => void }`
  - `Login(props: { api: Api; onSignedIn(): void; renderGoogleButton(el: HTMLElement, onCredential: (idToken: string) => void): void })`

- [ ] **Step 1: Viết test**
  - API: gửi `Authorization: Bearer`, URL đúng, thân JSON; `login` không gửi token; các ánh xạ lỗi ở trên; `pull(7)` gọi `?since=7`.
  - Phiên: `set` rồi `get`; `clear`; `onChange` được gọi khi đổi và có hàm huỷ đăng ký.
  - Login: hiện tên app, một câu giới thiệu, nút Google (do `renderGoogleButton` vẽ), liên kết quyền riêng tư. Khi nút trả `idToken`: gọi `api.login`, thành công thì lưu token và gọi `onSignedIn`. `'auth'` → thông báo "Email này chưa được mời hoặc đăng nhập thất bại"; `'offline'` → "Mất mạng"; `'server'` → "Lỗi máy chủ, thử lại sau". Trong lúc chờ có trạng thái đang tải và nút bị khoá.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt; `renderGoogleButton` thật nạp `https://accounts.google.com/gsi/client` một lần và gọi `google.accounts.id.initialize` rồi `renderButton`. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): api client, session, login`.

### Task 3: Kho cục bộ và thao tác dữ liệu

**Files:**
- Create: `web/src/lib/db.ts`, `web/src/lib/store.ts`, `web/test/store.test.ts`

**Interfaces:**
- Produces:
  - `db`: Dexie với bảng `decks`, `cards`, `reviewStates`, `reviewLogs` (khoá `id` hoặc `card_id`, chỉ mục theo `deck_id`, `deleted_at`, `due_at`), `outbox` (khoá `[table+id]`, giữ `row` đầy đủ và `at`), `meta` (khoá `key`, giá trị bất kỳ; dùng cho `seq`, `lastSyncAt`)
  - `createStore(db: Db, o: { now(): number; uuid(): string }): Store` với:
    - `listCards(f: { deckId?: string; tag?: string; query?: string; status?: 'new' | 'learning' | 'due' }): Promise<Card[]>` (bỏ thẻ đã xoá; `query` khớp từ hoặc nghĩa không phân biệt hoa thường)
    - `getCard(id)`, `getState(cardId)`, `saveCard(c: Card)`, `deleteCards(ids: string[]): Promise<void>` (xoá mềm), `restoreCards(ids)`, `moveCards(ids, deckId)`, `createCard(input: { deckId; word; lemma; meanings: string[]; ipa; example }): Promise<Card>` (kèm `review_state` mới đến hạn ngay)
    - `listDecks()` (kèm số thẻ), `createDeck(name)`, `renameDeck(id, name)`, `deleteDeck(id, mode: { moveTo: string } | { deleteCards: true })`
    - `listTags(): Promise<{ tag: string; count: number }[]>`, `renameTag(from, to)`, `deleteTag(tag)`
  - Mọi thao tác ghi một lần trong một giao dịch Dexie: sửa bảng chính **và** đặt dòng đầy đủ vào `outbox`, `updated_at = now()`.

- [ ] **Step 1: Viết test** (`fake-indexeddb`, đồng hồ và uuid giả):
  - `saveCard` ghi bảng và `outbox`; sửa hai lần chỉ còn một dòng `outbox` với bản mới nhất.
  - `deleteCards` đặt `deleted_at = updated_at = now`, `listCards` không còn thấy; `restoreCards` đặt `deleted_at null` và `updated_at` **lớn hơn** lúc xoá kể cả khi đồng hồ lùi.
  - `listCards` lọc theo bộ, tag (khớp chính xác một mục trong chuỗi cách nhau bằng dấu phẩy, không khớp một phần), `query` (từ và nghĩa, hoa thường), trạng thái `new` (`reps = 0`), `due` (`due_at <= now`), `learning` (còn lại).
  - `createCard` tạo cả `card` và `review_state` (`due_at = now`, `state 0`), hai dòng trong `outbox`.
  - `deleteDeck` với bộ có thẻ: chuyển thẻ sang bộ khác (mỗi thẻ vào `outbox`) hoặc xoá mềm cả thẻ; bộ mặc định (`is_default = 1`) bị từ chối bằng lỗi; bộ không có thẻ xoá thẳng.
  - `listDecks` đếm thẻ chưa xoá; `renameDeck` từ chối tên rỗng hoặc dài hơn 200.
  - Tag: `listTags` đếm đúng, bỏ tag rỗng và trùng trong một thẻ; `renameTag('a','b')` sửa mọi thẻ chứa `a` và gộp khi thẻ đã có `b`; `deleteTag` gỡ khỏi mọi thẻ; mỗi thẻ đổi đều vào `outbox`.
  - Ràng buộc đầu vào theo giới hạn của API (từ > 64, nghĩa > 2000, tags > 500) → ném lỗi có thông điệp, không ghi gì.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): local store and outbox`.

### Task 4: Bộ đồng bộ

**Files:**
- Create: `web/src/lib/sync.ts`, `web/test/sync.test.ts`

**Interfaces:**
- Consumes: `db`, `Api`, `session`.
- Produces: `createSync(o: { db: Db; api: Api; now(): number; onAuthLost(): void }): { syncNow(): Promise<SyncResult>; start(): () => void; pendingCount(): Promise<number> }` với `SyncResult = { ok: true; pushed: number; pulled: number } | { ok: false; error: ApiError }`. `start()` đăng ký các sự kiện đồng bộ ở quyết định 6 và trả hàm huỷ.

- [ ] **Step 1: Viết test** (API giả ghi lại các lần gọi):
  - **Đẩy:** `outbox` 45 mục → ba lần `push` với 20, 20, 5 mục theo đúng thứ tự cũ nhất trước; chỉ khi API trả ok mới xoá các mục đó khỏi `outbox`.
  - **Mất mạng giữa chừng:** lô thứ hai lỗi `'offline'` → lô thứ nhất đã xoá, lô thứ hai và sau giữ nguyên, kết quả `{ok:false,error:'offline'}`; chạy lại thì đẩy tiếp phần còn lại.
  - **Kéo:** gọi `pull(seq đã lưu)`; áp dụng các mục vào đúng bảng; lưu `seq` mới trong `meta`; `more = true` thì kéo tiếp đến hết; `pull` trả cùng `seq` vô hạn có `more = true` thì dừng sau tối đa 50 trang và báo lỗi `'server'`.
  - **Xung đột:** bản kéo về cũ hơn bản cục bộ thì bỏ qua; bằng hoặc mới hơn thì ghi; dòng đang nằm trong `outbox` chỉ bị ghi đè khi bản kéo về có `updated_at` **lớn hơn** bản trong `outbox`. `review_logs` chỉ thêm, trùng `id` thì bỏ qua.
  - **Xoá mềm** kéo về làm thẻ biến khỏi `listCards`.
  - **Chạy song song:** gọi `syncNow()` hai lần cùng lúc → chỉ một lượt thật chạy, lượt kia trả cùng kết quả (hoặc chờ lượt đang chạy); API không nhận push trùng.
  - **Hết phiên:** API trả `'auth'` ở push hay pull → gọi `onAuthLost()` một lần, **không xoá** dữ liệu cục bộ và `outbox`.
  - **`start()`:** gọi đồng bộ ngay khi bắt đầu, khi sự kiện `focus` và `online` bắn, mỗi 60 giây (hẹn giờ giả); sau khi huỷ không còn gọi nữa; thay đổi cục bộ được đồng bộ sau 1 giây (gom nhiều thay đổi thành một lần).
  - `pendingCount` bằng số dòng trong `outbox`.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt; khoá chạy song song bằng một `Promise` đang chờ. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): sync engine`.

### Task 5: Khung điều hướng, bốn trạng thái và Hôm nay (khung)

**Files:**
- Create: `web/src/components/Shell.tsx`, `State.tsx`, `Confirm.tsx`, `web/src/pages/Today.tsx`, `web/test/shell.test.tsx`
- Modify: `web/src/App.tsx` (chỉ vào route khi đã đăng nhập; chưa đăng nhập thì `/login`; khởi động `sync.start()`)

**Interfaces:**
- Produces:
  - `State<T>(props: { loading: boolean; error?: string | null; empty?: boolean; emptyView: ReactNode; onRetry?(): void; children: ReactNode })` — vẽ đúng một trong bốn trạng thái
  - `Confirm(props: { open: boolean; title: string; body: string; confirmLabel: string; danger?: boolean; onConfirm(): void; onCancel(): void })`
  - `Shell` có thanh bên (≥ 900 px) hoặc thanh dưới (Hôm nay, Thẻ, Cài đặt), nhãn "Đang đồng bộ…", "Đã đồng bộ", "Mất mạng, sẽ đồng bộ sau" theo kết quả `syncNow`
  - `Today` hiện số thẻ đến hạn (`due_at <= now`, chưa xoá) và nút "Bắt đầu ôn" bị khoá kèm chú thích "Sắp có" (kế hoạch 2B)

- [ ] **Step 1: Viết test**
  - `State`: tải → chỉ hiện chỉ báo tải; lỗi → thông điệp và nút Thử lại gọi `onRetry`; `empty` → `emptyView`; còn lại → `children`.
  - `Confirm`: Esc và nút Huỷ gọi `onCancel`; nút xác nhận gọi `onConfirm`; `danger` đổi kiểu nút; khi mở thì tiêu điểm nằm trong hộp.
  - `Shell`: ba mục điều hướng; mục đang mở có `aria-current`; chưa đăng nhập vào `/cards` bị đưa về `/login`; có token thì vào được.
  - `Today`: đếm đúng thẻ đến hạn, không đếm thẻ đã xoá.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt (dùng `useLiveQuery` của `dexie-react-hooks` để UI tự cập nhật khi dữ liệu đổi). **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): shell, states, today stub`.

### Task 6: Danh sách thẻ (A5)

**Files:**
- Create: `web/src/pages/Cards.tsx`, `web/test/cards.test.tsx`

**Interfaces:**
- Consumes: `Store`, `State`, `Confirm`.
- Produces: `Cards(props: { store: Store; speak?(text: string): void })`.

- [ ] **Step 1: Viết test** (store thật trên `fake-indexeddb`, đồng hồ giả):
  - Mỗi dòng có từ, nghĩa chính (phần tử đầu của mảng JSON), tên bộ, ngày ôn tới.
  - Ô tìm theo từ hoặc nghĩa; lọc theo bộ, tag, trạng thái (mới, đang học, đến hạn); kết hợp nhiều bộ lọc.
  - Trạng thái trống ("Chưa có thẻ", hướng dẫn cài extension) **khác** trạng thái không có kết quả tìm kiếm ("Không có thẻ khớp", nút xoá bộ lọc).
  - Chọn nhiều thẻ: hiện thanh thao tác "Chuyển bộ" và "Xoá"; chuyển bộ gọi `moveCards`; xoá phải qua `Confirm`, rồi hiện thanh "Đã xoá N thẻ" kèm nút Hoàn tác trong 5 giây (đồng hồ giả: bấm ở 4,9 giây khôi phục thẻ; ở 5,1 giây nút đã biến mất).
  - Nút "Thêm thẻ" mở hộp: gõ từ thì gợi ý nghĩa và phiên âm từ `lookup` (không có câu, không gọi AI); lưu được cả khi không tra ra từ (tự gõ nghĩa); lưu xong thẻ xuất hiện trong danh sách.
  - Từ và nghĩa chứa `<img src=x onerror=alert(1)>` hiện nguyên chữ, không có phần tử `img`.
  - Lỗi đọc dữ liệu hiện trạng thái lỗi với nút Thử lại.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): card list`.

### Task 7: Chi tiết và sửa thẻ (A6)

**Files:**
- Create: `web/src/pages/CardDetail.tsx`, `web/src/lib/speech.ts`, `web/test/detail.test.tsx`

**Interfaces:**
- Produces: `speak(text: string, o?: { lang?: string; rate?: number }): void` (Web Speech API, mặc định `en-US`; không có `speechSynthesis` thì không làm gì, không ném lỗi); `CardDetail(props: { store: Store; speak(text: string): void; openUrl(url: string): void })`.

- [ ] **Step 1: Viết test**
  - Hiện đủ các ô: từ, danh sách nghĩa (thêm, sửa, xoá từng nghĩa), phiên âm, ví dụ, câu gốc, link trang, bộ (danh sách chọn), tag.
  - Lưu ghi qua `saveCard` với `meaning_vi` là chuỗi JSON mảng; xoá hết nghĩa hoặc từ rỗng → khoá nút Lưu và báo lý do; vượt giới hạn của API → báo lỗi tại ô tương ứng.
  - Lịch sử ôn: số lần ôn (`reps`), số lần quên (`lapses`), ngày ôn tới (`due_at`).
  - Nút nghe gọi `speak(word)`; nút mở trang gốc gọi `openUrl` chỉ khi `source_url` bắt đầu bằng `http://` hoặc `https://`.
  - Rời màn hình khi đã sửa mà chưa lưu → hỏi lại; chưa sửa thì rời thẳng.
  - Xoá qua `Confirm`, rồi về danh sách kèm hoàn tác 5 giây.
  - Thẻ không tồn tại hoặc đã xoá → trạng thái "Không tìm thấy thẻ".
  - Nội dung độc hiện nguyên chữ.
  - `speak` với `speechSynthesis` không có: không ném lỗi.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): card detail and speech`.

### Task 8: Bộ thẻ và tag (A7)

**Files:**
- Create: `web/src/pages/Decks.tsx`, `web/test/decks.test.tsx`

**Interfaces:**
- Produces: `Decks(props: { store: Store })`.

- [ ] **Step 1: Viết test**
  - Danh sách bộ kèm số thẻ; tạo bộ (tên rỗng bị chặn); đổi tên tại chỗ.
  - Bộ "Chung" không có nút xoá; đổi tên được.
  - Xoá bộ có thẻ: hộp bắt chọn "Chuyển thẻ sang bộ khác" (kèm danh sách bộ đích, không gồm chính nó) hoặc "Xoá cả thẻ", chưa chọn thì nút xác nhận khoá; xoá bộ rỗng chỉ cần xác nhận.
  - Danh sách tag kèm số thẻ; đổi tên tag (gộp khi trùng) và xoá tag đều qua `Confirm`.
  - Bốn trạng thái: không có tag nào hiện "Chưa có tag".
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(web): decks and tags`.

### Task 9: Cài đặt (A9), nối đồng bộ và kiểm cổng

**Files:**
- Create: `web/src/pages/Settings.tsx`, `web/test/settings.test.tsx`, `web/README.md`
- Modify: `web/src/App.tsx`, `AGENTS.md` mục 9 khi qua cổng

**Interfaces:**
- Produces: `Settings(props: { api: Api; sync: Sync; email: string; onSignOut(): void })`.

- [ ] **Step 1: Viết test**
  - Hiện email, số lượt AI đã dùng hôm nay và còn lại (từ `api.summary()`), thời điểm đồng bộ cuối (từ `meta`), ghi nguồn từ điển (tên, giấy phép CC BY-SA 4.0 và liên kết repo).
  - Mất mạng khi lấy `summary`: phần AI hiện "Không tải được", các phần khác vẫn hiện.
  - "Đồng bộ ngay" gọi `syncNow` và hiện kết quả.
  - Đăng xuất: nếu `pendingCount() > 0` thì hỏi lại kèm số mục chưa đồng bộ; xác nhận thì xoá token và toàn bộ dữ liệu cục bộ rồi gọi `onSignOut`; không còn mục chờ thì đăng xuất ngay.
  - Nút "Xoá tài khoản" hiện nhưng bị khoá kèm chú thích "Có ở bản phát hành" (FR-16 thuộc giai đoạn 5).
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt. **Step 4:** PASS; toàn bộ `npm run typecheck`, `npm test`, `npm run build` sạch.
- [ ] **Step 5:** Viết `README.md`: lệnh chạy, biến môi trường, và các việc của chủ dự án đánh dấu rõ:
  1. Trong OAuth client Google, thêm vào **Authorized JavaScript origins**: `http://localhost:5173` (và origin production ở kế hoạch 2B).
  2. Điền `web/.env.local` với `VITE_API_BASE` và `VITE_GOOGLE_CLIENT_ID`.
  3. Thêm `http://localhost:5173` vào `vars.ALLOWED_ORIGINS` của `api/wrangler.jsonc`, rồi deploy lại API (hỏi trước).
  4. `npm run dev`.
- [ ] **Step 6:** Kiểm tay, ghi kết quả từng dòng vào README:
  1. Đăng nhập Google trên `localhost:5173` thành công; email ngoài danh sách bị từ chối.
  2. Thẻ đã lưu bằng extension xuất hiện trên web sau lần đồng bộ đầu.
  3. Sửa nghĩa trên web rồi gọi `GET /sync/pull?since=0` thấy bản mới; bôi đen lưu thêm thẻ bằng extension thì web hiện sau tối đa 60 giây hoặc khi quay lại tab.
  4. Xoá thẻ rồi hoàn tác trong 5 giây; sau 5 giây không hoàn tác được.
  5. Tạo bộ, chuyển thẻ sang bộ mới, xoá bộ (chọn chuyển thẻ); bộ "Chung" không xoá được.
  6. Tắt mạng, sửa một thẻ, bật mạng: thay đổi lên server, không trùng.
  7. Đăng xuất khi còn mục chưa đồng bộ: có hỏi lại; sau đăng xuất mở lại không còn dữ liệu cũ.
  8. Giao diện đúng ở cửa sổ rộng 1200 px (thanh bên) và 600 px (thanh dưới); chế độ sáng và tối.
- [ ] **Step 7:** Hỏi, rồi commit `feat(web): settings and sync wiring`.

---

## Cổng của kế hoạch 2A

- [ ] `npm run typecheck`, `npm test`, `npm run build` trong `web/` sạch.
- [ ] Tám dòng kiểm tay ở Task 9 đạt trên Chrome (Edge nếu có thể).
- [ ] Thay đổi sửa trên web và trên extension đều thấy ở phía còn lại qua API.

Giai đoạn 2 chỉ qua cổng khi kế hoạch 2B (ôn tập: Hôm nay, phiên ôn, FSRS, phát âm, kết quả, deploy) cũng xong.
