# Giai đoạn 1B: Extension Chrome và Edge — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bôi đen một từ trên trang web bất kỳ, thấy nghĩa theo câu, bấm một lần để lưu thẻ vào tài khoản của mình.

**Architecture:** Manifest V3. Content script phát hiện vùng chọn và vẽ popup trong Shadow DOM; service worker (background) giữ token, gọi API và là nơi duy nhất nói chuyện với mạng. Logic thuần (cắt câu, máy trạng thái kích hoạt, dựng thẻ, client API) nằm ở `src/lib/` và test bằng Vitest không cần trình duyệt; phần vẽ giao diện test bằng `happy-dom`.

**Tech Stack:** TypeScript, esbuild (bundle), Vitest + happy-dom, `chrome.*` API qua lớp mỏng. Không framework giao diện. Chọn bản mới nhất khi cài, ghi bản đã dùng vào `extension/package.json`.

**Spec:** `docs/frd.md` (FR-01 đến FR-07, FR-12, Hiển thị popup, Yêu cầu phi chức năng), `docs/screens.md` (E1–E4). API đã có: `docs/superpowers/plans/2026-12-09-phase1a-api.md`. Luật repo: `AGENTS.md`.

## Global Constraints

- Chỉ Chrome và Edge, Manifest V3, cài dạng load unpacked. Không có khoá bí mật trong extension; Google Client ID và địa chỉ API là cấu hình công khai.
- Popup rộng 360 px, cao tối đa 480 px (nội dung dài thì cuộn), tự lật vị trí khi sát mép. Icon 24×24 px cạnh cuối vùng chọn, không che chữ.
- Popup xuất hiện trong 300 ms sau khi kích hoạt (bấm icon hoặc hết N ms): vẽ khung chờ ngay, không đợi mạng. Nghĩa từ điển dưới 1 giây, AI tối đa 5 giây.
- Hai kiểu kích hoạt: **Bấm icon** (mặc định) và **Tự động** (giữ vùng chọn N ms, N từ 200 đến 2.000, mặc định 500; chỉ tối đa 5 từ, dài hơn thì hiện icon; đổi vùng chọn trước khi hết N ms thì huỷ).
- Không kích hoạt trong `input`, `textarea`, ô mật khẩu, phần tử `contenteditable`, và trang người dùng đã tắt.
- Chỉ gửi từ và câu chứa từ (tối đa 300 ký tự), chỉ khi tra. Không gửi gì lúc chỉ bôi đen ở kiểu bấm icon.
- Mọi chữ lấy từ trang hoặc từ API được vẽ bằng `textContent`, không bao giờ `innerHTML`. Shadow root ở chế độ `closed`.
- Bấm ra ngoài hoặc Esc đóng popup; Enter lưu thẻ.
- Hạn mức AI 50 lượt/ngày do API giữ; hết lượt thì chỉ hiện nghĩa từ điển, vẫn lưu được.
- AI trả về sau không được đổi lựa chọn người dùng đã bấm hay đã gõ.
- Lưu thẻ cần mạng ở giai đoạn 1: mất mạng thì báo lỗi và nút thử lại, không mất nghĩa đã chọn.
- Bấm Lưu hai lần chỉ ra một thẻ (id thẻ tạo một lần cho mỗi popup).
- Hỏi chủ dự án trước khi: tạo khoá ký extension, đăng ký redirect URI trong Google Cloud, commit. Không commit `key.pem`. Commit message không có dòng `Co-Authored-By`.

## Quyết định tôi đã tự chọn (chủ dự án xem khi duyệt kế hoạch)

1. **Chỉ esbuild, không framework.** Popup có ít trạng thái; một hàm `render(state)` thay phần tử là đủ.
2. **Đăng nhập bằng `chrome.identity.launchWebAuthFlow`** với `response_type=id_token`, chạy được ở cả Chrome và Edge (`getAuthToken` thì Edge không dùng được). API không kiểm `nonce`, nên một ID token bị lộ dùng lại được trong tối đa 1 giờ; chấp nhận vì token gắn `aud` của ta và chỉ đổi ra phiên của chính chủ.
3. **ID extension cố định bằng trường `key`** trong manifest. Cặp khoá do chủ dự án tạo, `key.pem` nằm ngoài git, khoá công khai nằm trong `extension/key.pub`.
4. **Service worker gọi API, token ở `chrome.storage.local`**, content script không bao giờ thấy token. Quyền truy cập API đi bằng `host_permissions`, không cần CORS.
5. **Lấy danh sách bộ thẻ bằng `GET /sync/pull`** và chỉ giữ các mục `decks` (API chưa có endpoint riêng). Chấp nhận pull cả thẻ; sẽ tốn hơn khi có nhiều thẻ, lúc đó thêm `GET /decks`.
6. **Hoàn tác = đẩy lại thẻ với `deleted_at`** (xoá mềm), `updated_at` lớn hơn bản vừa lưu.
7. **Cảnh báo trùng (FR-07, P1) để sau cổng giai đoạn 1**, vì cần danh sách thẻ trong extension. Dòng "Từ đã lưu" ở E2 chưa làm.
8. **Nút "Mở web để ôn" ẩn** khi `webUrl` trong cấu hình còn trống (web có ở giai đoạn 2).
9. **Nhãn từ loại** tiếng Việt: `noun` danh từ, `verb` động từ, `adj` tính từ, `adv` trạng từ, `prep` giới từ; loại khác hiện nguyên.

## Review Focus

- Bôi đen trong ô nhập, ô mật khẩu, `contenteditable`: không hiện icon, không gửi gì (Task 4, 6).
- Đổi vùng chọn trước N ms, hoặc chọn hơn 5 từ ở kiểu tự động: không có request nào (Task 4).
- Vùng chọn không có chữ cái Latin (tiếng Việt, số, emoji), rỗng, hoặc dài cả đoạn: bỏ qua, không gửi (Task 3).
- Câu hoặc nghĩa chứa `<img onerror=...>` hay `<script>`: hiện nguyên chữ, không chạy (Task 6).
- AI trả về sau khi người dùng đã bỏ tích, tích thêm hoặc gõ nghĩa riêng: lựa chọn giữ nguyên (Task 6).
- Token hết hạn giữa chừng (401), và mất mạng khi tra hoặc khi lưu: hiện đúng trạng thái, không lặp vô hạn, không mất nghĩa đã chọn (Task 2, 6).
- Bấm Lưu hai lần, hoặc Enter rồi bấm nút: một thẻ (Task 5, 6).

---

## File Structure

```text
extension/
  package.json, tsconfig.json, vitest.config.ts
  config.json              apiBase, googleClientId, webUrl (công khai, commit)
  key.pub                  khoá công khai (commit); key.pem do chủ dự án giữ, KHÔNG commit
  .gitignore               dist/, node_modules/, key.pem
  scripts/build.mjs        bundle + ghi dist/manifest.json
  scripts/extension-id.mjs in ID suy ra từ key.pub
  src/
    manifest.ts            buildManifest(config, publicKey)
    messages.ts            kiểu tin nhắn giữa các phần
    lib/api.ts             client API
    lib/auth.ts            URL đăng nhập Google, đọc id_token
    lib/settings.ts        mặc định và kiểm tra cài đặt
    lib/sentence.ts        cắt câu, đếm từ, luật bỏ qua
    lib/trigger.ts         máy trạng thái kích hoạt
    lib/cards.ts           dựng thẻ, dựng hoàn tác
    background.ts          service worker
    content/popup.ts       popup Shadow DOM
    content/index.ts       nối vùng chọn, trigger, popup
    menu.html, menu.ts     E3
    options.html, options.ts   E4
  test/*.test.ts
  README.md                cách nạp, thử, kiểm cổng
```

Kiểu chung:

```ts
export interface Settings { mode: 'click' | 'auto'; delayMs: number; defaultDeckId: string | null; disabledHosts: string[] }
export interface DictEntry { pos: string; ipa: string; meanings: string[]; examples: string[] }
export interface LookupResult { lemma: string; found: boolean; ipa: string; entries: DictEntry[]; ai: AiResult | null }
export interface AiResult { index: number; meaning_vi: string; note: string; model: string }
export interface Deck { id: string; name: string; is_default: number }
export interface Summary { due: number; aiRemaining: number; recent: { id: string; word: string; meaning_vi: string; updated_at: number }[] }
export type SyncItem = { table: 'decks' | 'cards' | 'review_states' | 'review_logs'; row: Record<string, unknown> }; // same shape as the API
export type ApiError = 'auth' | 'offline' | 'limit' | 'server';
export type Reply<T> = { ok: true; data: T } | { ok: false; error: ApiError };
```

---

### Task 1: Khung dự án, manifest và build

**Files:**
- Create: `extension/package.json`, `tsconfig.json`, `vitest.config.ts`, `.gitignore`, `config.json`, `scripts/build.mjs`, `scripts/extension-id.mjs`, `src/manifest.ts`, `test/manifest.test.ts`
- Modify: `AGENTS.md` mục 7 (lệnh thật của `extension/`)

**Interfaces:**
- Produces: `buildManifest(config: { apiBase: string; googleClientId: string }, publicKey: string): object`; `extensionId(publicKeyBase64: string): string` (32 ký tự a–p, theo cách Chrome suy ra ID: SHA-256 của khoá DER, 16 byte đầu, mỗi nibble thành `a`–`p`).

- [ ] **Step 1: Viết test** `manifest.test.ts`:
  - `manifest_version` là 3; `permissions` đúng `['storage', 'identity', 'activeTab']`; `host_permissions` chứa `${apiBase}/*` và không có `<all_urls>`.
  - `content_scripts[0].matches` là `['<all_urls>']`, `all_frames: false`, `run_at: 'document_idle'`.
  - `key` bằng khoá truyền vào; `background.service_worker` là `background.js`; `action.default_popup` là `menu.html`; `options_page` là `options.html`.
  - `extensionId('<khoá thử>')` có 32 ký tự thuộc `a-p`, cùng khoá ra cùng ID, khác khoá ra ID khác.
- [ ] **Step 2:** `cd extension && npm test` → FAIL (chưa có dự án).
- [ ] **Step 3:** `npm init`, cài `esbuild`, `typescript`, `vitest`, `happy-dom`, `@types/chrome`. Viết `buildManifest`, `extensionId`, `scripts/build.mjs` (bundle `background`, `content/index`, `menu`, `options` ra `dist/`, chép html, ghi `manifest.json`). `config.json` ban đầu để trống `apiBase` và `googleClientId`; build báo lỗi rõ khi trống.
- [ ] **Step 4:** Test PASS; `npm run typecheck` sạch.
- [ ] **Step 5:** Cập nhật `AGENTS.md` mục 7: lệnh `npm run typecheck`, `npm test`, `npm run build` trong `extension/`.
- [ ] **Step 6:** Hỏi, rồi commit `feat(extension): scaffold and manifest`.

### Task 2: Client API và đăng nhập Google

**Files:**
- Create: `extension/src/lib/api.ts`, `extension/src/lib/auth.ts`, `extension/src/messages.ts`, `extension/test/api.test.ts`, `extension/test/auth.test.ts`

**Interfaces:**
- Produces:
  - `createApi(opts: { baseUrl: string; getToken(): Promise<string | null>; fetch?: typeof fetch }): Api`
  - `Api = { login(idToken: string): Promise<Reply<{ token: string; user: { id: string; email: string } }>>; lookup(word: string, sentence?: string): Promise<Reply<LookupResult>>; lookupAi(word: string, sentence: string): Promise<Reply<AiResult & { remaining: number }>>; push(changes: SyncItem[]): Promise<Reply<{ seq: number; applied: number; ignored: number }>>; pull(since: number): Promise<Reply<{ seq: number; items: SyncItem[]; more: boolean }>>; summary(): Promise<Reply<Summary>> }`
  - `buildGoogleAuthUrl(o: { clientId: string; redirectUri: string; nonce: string }): string` (`response_type=id_token`, `scope=openid email`, `prompt=select_account`)
  - `parseIdToken(redirectedUrl: string): string | null` (đọc `id_token` trong phần `#`)
  - Tin nhắn: `type Msg = { type: 'session' } | { type: 'signIn' } | { type: 'signOut' } | { type: 'lookup'; word: string; sentence: string } | { type: 'lookupAi'; word: string; sentence: string } | { type: 'decks' } | { type: 'save'; changes: SyncItem[] } | { type: 'summary' }`

- [ ] **Step 1: Viết test** (fetch giả):
  - Mọi request có `Authorization: Bearer <token>` trừ `login`; URL ghép đúng `baseUrl`.
  - HTTP 401 → `{ok:false, error:'auth'}`; 429 → `'limit'`; 5xx và 502 → `'server'`; `fetch` ném lỗi mạng → `'offline'`; thân trả về không phải JSON → `'server'`.
  - `lookupAi` gửi `{word, sentence}`; `push` gửi `{changes}`; `pull` gọi `?since=<n>`.
  - `buildGoogleAuthUrl` chứa `response_type=id_token`, `client_id`, `redirect_uri` đã mã hoá, `nonce`, `prompt=select_account`.
  - `parseIdToken('https://x.chromiumapp.org/#id_token=abc&state=1')` → `'abc'`; URL có `#error=access_denied` hoặc không có token → `null`.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(extension): api client and google auth helpers`.

### Task 3: Cài đặt, cắt câu và luật bỏ qua

**Files:**
- Create: `extension/src/lib/settings.ts`, `extension/src/lib/sentence.ts`, `extension/test/settings.test.ts`, `extension/test/sentence.test.ts`

**Interfaces:**
- Produces:
  - `DEFAULT_SETTINGS: Settings` = `{ mode: 'click', delayMs: 500, defaultDeckId: null, disabledHosts: [] }`; `normalizeSettings(raw: unknown): Settings` (giá trị lạ về mặc định, `delayMs` kẹp trong 200–2000, bỏ host trùng, viết thường)
  - `countWords(text: string): number`
  - `isLookupable(text: string): boolean` (đã cắt khoảng trắng; có ít nhất một chữ cái Latin; tối đa 64 ký tự; không chứa xuống dòng)
  - `extractSentence(block: string, start: number, end: number): string` (câu chứa vùng chọn, cắt theo `. ! ?` rồi khoảng trắng và theo xuống dòng, bỏ khoảng trắng thừa, tối đa 300 ký tự và khi dài hơn thì lấy đoạn quanh vùng chọn)
  - `shouldIgnoreTarget(el: Element | null, host: string, settings: Settings): boolean`

- [ ] **Step 1: Viết test**
  - `normalizeSettings({delayMs: 50})` → 200; `5000` → 2000; `mode: 'x'` → `'click'`; `null` → mặc định.
  - `countWords('  give   up ')` = 2; `isLookupable('bank')` đúng; `''`, `'   '`, `'123'`, `'ngân hàng'`, `'😀'`, `'a'.repeat(65)`, `'two\nlines'` đều sai.
  - `extractSentence('We sat. The bank of the river is wide! Yes.', 12, 16)` = `'The bank of the river is wide!'`; vùng chọn ở câu đầu và câu cuối; văn bản không có dấu câu; chuỗi 2.000 ký tự không dấu chấm cho kết quả ≤ 300 ký tự và vẫn chứa vùng chọn; `'Dr. Smith went home.'` không cắt sau `Dr.` làm mất vùng chọn `Smith`.
  - `shouldIgnoreTarget`: `input`, `textarea`, `input[type=password]`, phần tử con của `contenteditable`, `select` → `true`; thẻ `p` thường → `false`; host nằm trong `disabledHosts` → `true`; so host không phân biệt hoa thường.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(extension): settings, sentence extraction, ignore rules`.

### Task 4: Máy trạng thái kích hoạt

**Files:**
- Create: `extension/src/lib/trigger.ts`, `extension/test/trigger.test.ts`

**Interfaces:**
- Produces:
  - `type PickedText = { text: string; words: number; rect: { left: number; top: number; right: number; bottom: number } }`
  - `createTrigger(o: { getSettings(): Settings; setTimer?: typeof setTimeout; clearTimer?: typeof clearTimeout; onIcon(sel: PickedText): void; onOpen(sel: PickedText): void; onHide(): void }): { select(sel: PickedText | null): void; dispose(): void }`
  - Quy tắc: `select(null)` hoặc văn bản không `isLookupable` → `onHide()`. Kiểu `click`: `onIcon(sel)`. Kiểu `auto`: nếu `words ≤ 5` đặt hẹn giờ `delayMs`, hết giờ gọi `onOpen(sel)`; nếu `words > 5` gọi `onIcon(sel)`. Vùng chọn mới hoặc `null` huỷ hẹn giờ đang chờ. Vùng chọn y hệt vùng cũ không đặt lại hẹn giờ.

- [ ] **Step 1: Viết test** (hẹn giờ giả do test điều khiển):
  - Kiểu `click`: chọn một từ → `onIcon` một lần, không có `onOpen`.
  - Kiểu `auto`, N = 500: chọn, tới 499 ms chưa gọi gì; tới 500 ms gọi `onOpen` đúng một lần.
  - Đổi vùng chọn ở 300 ms: lần cũ bị huỷ, lần mới tính lại từ 0.
  - `select(null)` ở 200 ms: `onHide`, về sau không có `onOpen`.
  - 6 từ ở kiểu `auto` → `onIcon`, không có hẹn giờ; đúng 5 từ → có hẹn giờ.
  - Văn bản `'ngân hàng'` hoặc rỗng → `onHide`, không hẹn giờ.
  - Chọn lại đúng vùng chọn cũ ở 400 ms không kéo dài thời gian chờ.
  - Đổi `delayMs` trong cài đặt thì lần chọn kế tiếp dùng giá trị mới.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(extension): selection trigger state machine`.

### Task 5: Dựng thẻ khi lưu và khi hoàn tác

**Files:**
- Create: `extension/src/lib/cards.ts`, `extension/test/cards.test.ts`

**Interfaces:**
- Produces:
  - `type SaveInput = { cardId: string; deckId: string; word: string; lemma: string; ipa: string; example: string; sentence: string; url: string; tags: string; meanings: { text: string; from: 'ai' | 'dict' | 'manual' }[]; now: number }`
  - `buildSave(i: SaveInput): SyncItem[]` — hai mục: `cards` và `review_states` (`state 0`, `due_at = now`, các số 0, `last_review_at null`, `updated_at = now`)
  - `buildUndo(i: SaveInput, now: number): SyncItem[]` — thẻ cũ với `deleted_at = updated_at = max(now, i.now + 1)`
  - `cleanUrl(href: string): string` — bỏ phần `#...`, giữ `http(s)`, trả `''` với giao thức khác

- [ ] **Step 1: Viết test**
  - `buildSave` ra đúng cột của `cards`: `meaning_vi` là chuỗi JSON mảng nghĩa theo thứ tự đã chọn; `meaning_source` là `'ai'` nếu có nghĩa từ AI, ngược lại `'manual'` nếu có nghĩa tự gõ, ngược lại `'dict'`; `word` giữ nguyên chữ người dùng bôi đen, `lemma` viết thường.
  - Không nghĩa nào được chọn → ném lỗi (nút Lưu phải bị khoá trước đó).
  - Gọi `buildSave` hai lần cùng đầu vào cho kết quả giống hệt (id không đổi), để bấm Lưu hai lần là upsert chứ không phải hai thẻ.
  - `buildUndo` đặt `deleted_at` lớn hơn `updated_at` của lần lưu, ngay cả khi đồng hồ lùi.
  - `cleanUrl('https://a.test/p?x=1#frag')` = `'https://a.test/p?x=1'`; `'chrome://settings'` và `'file:///a'` → `''`.
  - Mọi `row` đi qua kiểm tra đủ trường API đòi: `id` là UUID, `updated_at` là số nguyên, `meaning_vi` parse ra mảng.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt. **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(extension): card building`.

### Task 6: Popup tra và lưu (E2)

**Files:**
- Create: `extension/src/content/popup.ts`, `extension/test/popup.test.ts`

**Interfaces:**
- Consumes: `PickedText`, `LookupResult`, `AiResult`, `Deck`, `buildSave`, `buildUndo`, `Reply`.
- Produces: `openPopup(o: PopupOptions): { close(): void; setLookup(r: Reply<LookupResult>): void; setAi(r: Reply<AiResult & {remaining:number}>): void; setSession(s: { signedIn: boolean; decks: Deck[]; defaultDeckId: string | null }): void }` với
  - `PopupOptions = { host: HTMLElement; anchor: PickedText['rect']; word: string; sentence: string; url: string; speak(text: string): void; onSave(changes: SyncItem[]): Promise<Reply<unknown>>; onSignIn(): void; onRetry(): void; onClose(): void; newId(): string; now(): number }`
  - Popup gắn một shadow root `closed` vào `host`, vẽ khung chờ **đồng bộ** trong `openPopup`, rồi cập nhật khi `setLookup`, `setAi`, `setSession` được gọi.

- [ ] **Step 1: Viết test** (`happy-dom`, mở shadow root bằng tham chiếu trả về từ `attachShadow` được spy):
  - **Khung chờ ngay:** ngay sau `openPopup`, trước mọi `setLookup`, đã có popup với từ đang tra.
  - **Hiển thị:** từ, phiên âm, nhãn từ loại tiếng Việt, câu với từ được tô, danh sách nghĩa có ô tích, ví dụ đầu tiên, danh sách bộ, ô tag, nút Lưu.
  - **AI đến sau:** nghĩa AI được đưa lên đầu có nhãn `AI` và tên model, ô tích của nó được bật **chỉ khi** người dùng chưa chạm vào danh sách; nếu người dùng đã bỏ tích, tích thêm hoặc gõ nghĩa riêng thì mọi lựa chọn của họ giữ nguyên và nghĩa AI hiện thêm không được tích.
  - **Trạng thái:** đang chờ AI ("AI đang chọn nghĩa…"); hết lượt (`error: 'limit'` → "Hết lượt AI hôm nay", vẫn lưu được); không tìm thấy (`found:false` → ô tự gõ đã mở và chọn sẵn); chưa đăng nhập (`error:'auth'` → nút "Đăng nhập bằng Google", bấm gọi `onSignIn`); mất mạng (báo lỗi, nút thử lại gọi `onRetry`); đã lưu ("Đã lưu vào <tên bộ>" kèm nút Hoàn tác).
  - **Lưu:** nút Lưu bị khoá khi không có nghĩa nào được tích; bấm Lưu gọi `onSave` với đúng `buildSave`; bấm hai lần và Enter rồi bấm nút đều chỉ gọi `onSave` với cùng `cardId`; lưu lỗi mạng giữ nguyên lựa chọn và cho thử lại; Hoàn tác gọi `onSave` với `buildUndo`.
  - **Bàn phím và đóng:** Enter lưu, Esc đóng, bấm ngoài popup đóng, và đóng thì gỡ shadow host.
  - **Chữ độc:** từ, câu, nghĩa, ví dụ chứa `<img src=x onerror=alert(1)>` và `<script>` hiện nguyên chữ; không có phần tử `img` hay `script` nào được tạo trong shadow root.
  - **Chỉnh nghĩa:** ✎ đổi một nghĩa tại chỗ; "+ Tự gõ nghĩa" thêm một dòng nhập, nghĩa rỗng không được tính.
  - **Vị trí:** rộng 360 px, `max-height` 480 px; vùng chọn sát mép phải hoặc đáy thì popup lật vào trong màn hình.
  - 🔊 gọi `speak(word)`.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt (DOM dựng bằng `document.createElement`, kiểu dáng trong một thẻ `<style>` bên trong shadow root, màu theo `prefers-color-scheme`). **Step 4:** PASS.
- [ ] **Step 5:** Hỏi, rồi commit `feat(extension): lookup and save popup`.

### Task 7: Nối content script, service worker và đăng nhập

**Files:**
- Create: `extension/src/background.ts`, `extension/src/content/index.ts`, `extension/test/background.test.ts`
- Modify: `extension/scripts/build.mjs` nếu cần

**Interfaces:**
- Consumes: `createApi`, `Msg`, `buildGoogleAuthUrl`, `parseIdToken`, `normalizeSettings`, `createTrigger`, `openPopup`, `extractSentence`, `shouldIgnoreTarget`, `cleanUrl`.
- Produces:
  - `createBackground(deps: { storage: { get(k: string): Promise<unknown>; set(o: object): Promise<void>; remove(k: string): Promise<void> }; api: Api; launchAuth(url: string): Promise<string>; redirectUri: string; clientId: string; newNonce(): string }): (msg: Msg) => Promise<Reply<unknown>>` — xử lý từng loại tin nhắn; `signIn` mở luồng Google, đổi lấy phiên qua `api.login`, lưu token; `decks` pull theo mốc `seq` đã lưu và giữ các mục `decks`; mọi `'auth'` từ API xoá token.
  - Content script: nghe `selectionchange` và `mouseup`, dựng `PickedText` từ `window.getSelection()` (vị trí của cuối vùng chọn), gọi `shouldIgnoreTarget`, chạy `createTrigger`; khi mở popup thì gửi `lookup` rồi `lookupAi` song song và chuyển kết quả vào `setLookup`, `setAi`, `setSession`; nút 🔊 đọc bằng `speechSynthesis` (giọng của thiết bị, FR-12).

- [ ] **Step 1: Viết test** `background.test.ts` (kho, API và luồng đăng nhập giả):
  - `signIn` thành công: lưu token, trả người dùng; người dùng huỷ cửa sổ Google (`launchAuth` ném lỗi) → `{ok:false, error:'auth'}`, không lưu gì; Google trả `error=access_denied` → như trên; API trả 403 (email chưa được mời) → báo `'auth'` và không lưu token.
  - `session` trả `signedIn` đúng; sau `signOut` token biến mất.
  - API trả `'auth'` ở `lookup` → token bị xoá và `session` về `signedIn:false`.
  - `decks`: lần đầu pull từ 0, lưu `seq` mới; lần sau pull từ `seq` đã lưu; chỉ giữ mục `decks` chưa xoá, bộ mặc định đứng đầu.
  - `save` chuyển nguyên `changes` cho `api.push`; lỗi `'offline'` trả nguyên cho nơi gọi.
  - Mỗi loại tin nhắn lạ → `{ok:false, error:'server'}` mà không ném.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt `createBackground`, đăng ký `chrome.runtime.onMessage` (trả `true` để giữ kênh cho phản hồi bất đồng bộ), `chrome.identity.launchWebAuthFlow({url, interactive: true})`; viết content script. Đọc cài đặt từ `chrome.storage.sync` và nghe `onChanged`.
- [ ] **Step 4:** Test PASS; `npm run typecheck` và `npm run build` sạch; `dist/` có `manifest.json`, `background.js`, `content.js`.
- [ ] **Step 5:** Hỏi, rồi commit `feat(extension): background worker and content script`.

### Task 8: Menu thanh công cụ (E3) và cài đặt (E4)

**Files:**
- Create: `extension/src/menu.html`, `extension/src/menu.ts`, `extension/src/options.html`, `extension/src/options.ts`, `extension/test/menu.test.ts`, `extension/test/options.test.ts`

**Interfaces:**
- Produces: `renderMenu(root: HTMLElement, s: { signedIn: boolean; email?: string; summary?: Summary; host: string; hostEnabled: boolean; webUrl: string }, h: { onToggleHost(): void; onSignIn(): void; onOpenWeb(): void; onOpenOptions(): void }): void` và `renderOptions(root: HTMLElement, s: Settings & { decks: Deck[]; email?: string }, h: { onChange(next: Settings): void; onSignOut(): void }): void`.

- [ ] **Step 1: Viết test**
  - Menu: hiện email, "AI còn lại" và "thẻ đến hạn"; 5 thẻ gần nhất (chữ độc vẫn là chữ); công tắc "Bật trên trang này" phản ánh `hostEnabled` và gọi `onToggleHost`; chưa đăng nhập thì chỉ còn nút đăng nhập; `webUrl` trống thì không có nút mở web; thiếu `summary` (mất mạng) vẫn vẽ phần còn lại.
  - Cài đặt: kiểu hiện popup là hai lựa chọn; thanh trượt N chỉ bật ở kiểu Tự động và nằm trong 200–2.000; đổi bộ mặc định, thêm và xoá trang đã tắt (thêm host trùng không tạo dòng thứ hai); đăng xuất gọi `onSignOut`; mọi thay đổi gọi `onChange` với giá trị đã qua `normalizeSettings`.
- [ ] **Step 2:** `npm test` → FAIL. **Step 3:** Cài đặt; `menu.ts` và `options.ts` đọc dữ liệu qua `chrome.runtime.sendMessage`, `chrome.storage.sync` và `chrome.tabs.query({active:true})` để lấy host. **Step 4:** PASS; `npm run build` sạch.
- [ ] **Step 5:** Hỏi, rồi commit `feat(extension): toolbar menu and options`.

### Task 9: Nạp thử trên Chrome và Edge, kiểm cổng

**Files:**
- Create: `extension/README.md`
- Modify: `AGENTS.md` mục 9 (nhật ký giai đoạn 1 khi đạt cổng)

Việc của chủ dự án đánh dấu rõ; agent không tự đăng ký redirect URI hay tạo khoá khi chưa được đồng ý từng bước.

- [ ] **Step 1:** README ghi các bước: tạo khoá (`openssl genrsa -out key.pem 2048`, rút khoá công khai ra `key.pub` bằng `openssl rsa -in key.pem -pubout -outform DER | openssl base64 -A`), chạy `node scripts/extension-id.mjs` để biết ID, điền `config.json`, `npm run build`, nạp thư mục `dist/` ở `chrome://extensions` và `edge://extensions` bằng "Load unpacked", đối chiếu ID hiển thị khớp với ID in ra.
- [ ] **Step 2:** Chủ dự án thêm redirect URI `https://<ID>.chromiumapp.org/` vào OAuth client Google (đã tạo ở `api/DEPLOY.md`), và API đã deploy với `GOOGLE_CLIENT_IDS`, `ALLOWED_EMAILS`.
- [ ] **Step 3:** Kiểm tay trên bản đã nạp, ghi kết quả từng dòng vào README:
  1. Đăng nhập bằng email trong danh sách thành công; email ngoài danh sách bị từ chối với thông báo rõ.
  2. Trên ba trang thật khác loại (một trang tin, Wikipedia, một trang có nhiều khung hoặc nội dung nạp động): bôi đen một từ, bấm icon, thấy nghĩa từ điển, rồi nghĩa AI, tích nghĩa, bấm Lưu → "Đã lưu".
  3. `GET /sync/pull?since=0` bằng token thật trả về thẻ vừa lưu, và Hoàn tác làm thẻ có `deleted_at`.
  4. Kiểu Tự động: giữ vùng chọn 500 ms mở popup; kéo chọn tiếp thì không mở.
  5. Bôi đen trong ô tìm kiếm của trang: không icon, không popup.
  6. Tắt mạng rồi bấm Lưu: báo lỗi, bật mạng bấm thử lại: lưu được.
  7. Popup mở nhanh sau khi bấm icon (đo bằng `performance.now()` trong console: dưới 300 ms đến khi có khung chờ).
- [ ] **Step 4:** Ghi nhật ký giai đoạn 1 vào `AGENTS.md` mục 9, đổi "Giai đoạn hiện tại" sang 2 khi chủ dự án xác nhận.
- [ ] **Step 5:** Hỏi, rồi commit `docs(extension): readme and phase 1 gate`.

---

## Cổng của kế hoạch 1B (cũng là cổng giai đoạn 1 khi 1A đã deploy)

- [ ] `npm run typecheck`, `npm test`, `npm run build` trong `extension/` sạch.
- [ ] ID extension hiển thị trên Chrome và Edge khớp với ID suy ra từ `key.pub`.
- [ ] Đăng nhập Google thật chạy trên cả hai trình duyệt.
- [ ] Lưu được thẻ từ ba trang thật; thẻ pull lại được qua API; Hoàn tác hoạt động.
- [ ] Còn nợ, ghi vào nhật ký: cảnh báo trùng (FR-07), `GET /decks` riêng, kiểm `nonce` ở API.
