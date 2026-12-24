# Đọc bài báo (FR-35, FR-36) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Đọc bài tiếng Anh theo chủ đề ngay trong web, bôi đen để tra, lưu từ và dịch câu.

**Architecture:** GitHub Actions chạy script trong `crawler/` tải 14 feed, đẩy vào `POST /ingest/articles`. Worker lưu D1, tự xoá bài cũ. Web lọc HTML ở client và dựng bằng React.

**Tech Stack:** Hono + D1; Node 24 (chạy thẳng file `.ts`) + `fast-xml-parser`; React + Dexie.

**Spec:** [docs/superpowers/specs/2026-12-24-article-reading-design.md](../specs/2026-12-24-article-reading-design.md)

## Global Constraints

- Chi phí 0 đồng, không dịch vụ cần thẻ. Dependency mới duy nhất: `fast-xml-parser` trong `crawler/`.
- Nội dung feed là dữ liệu không tin cậy: không `innerHTML`, không `dangerouslySetInnerHTML`.
- Chủ đề: `politics`, `finance`, `tech`, `environment`, `health`, `education`, `culture`, `games`, `sports`. Nhãn: Chính trị, Tài chính, Công nghệ và khoa học, Môi trường, Sức khoẻ, Giáo dục, Văn hoá, Game, Thể thao.
- Nguồn (`source`): `global-voices`, `conversation`, `pcgamer`, `espn`. Tên miền link cho phép: `globalvoices.org`, `theconversation.com`, `pcgamer.com`, `espn.com` (đúng tên miền hoặc tên miền con), chỉ `https`.
- Giới hạn: title 300, author 200, summary 500, content_html 200.000 ký tự; tối đa 10 bài mỗi feed mỗi lần; tối đa 10 bài mỗi request ingest.
- `ARTICLE_DAYS` mặc định 14. Secret mới: `INGEST_KEY`.
- `/translate`: câu 1–600 ký tự, tính một lượt AI, giới hạn 15 giây.
- Giao diện tiếng Việt, sáng/tối theo hệ thống; màn có dữ liệu đủ bốn trạng thái (dùng `components/State.tsx`).
- Test bắt buộc theo `AGENTS.md` mục 7. Hỏi trước khi commit, push, deploy, chạy migration thật, đặt secret. Commit không có dòng `Co-Authored-By`.
- Làm trên nhánh `feat/read-articles`.

## Review Focus

1. Cùng một bài ở hai feed hoặc chạy lại: chỉ một dòng (Task 1).
2. Link `http:`, `javascript:`, tương đối, hoặc tên miền giả (`espn.com.evil.io`): bỏ (Task 1, Task 4).
3. Feed dùng CDATA hoặc HTML đã mã hoá (`&lt;p&gt;`), thiếu toàn văn: đọc đúng, không hỏng cả feed (Task 2).
4. Vùng chọn dài hơn 600 ký tự hoặc trải nhiều đoạn: báo, không gọi API (Task 5).
5. Mở link bài đã bị xoá: thông báo "Bài đã bị xoá", không trắng màn hình (Task 4).

---

### Task 1: API lưu và đọc bài

**Files:**
- Create: `api/migrations/0009_articles.sql`, `api/src/articles.ts`
- Modify: `api/src/app.ts`, `api/src/types.ts` (`INGEST_KEY?: string; ARTICLE_DAYS?: string`), `api/wrangler.jsonc` (var `ARTICLE_DAYS: "14"`)
- Test: `api/test/articles.test.ts`

**Interfaces — Produces:**
- `POST /ingest/articles` body `{articles: Incoming[]}` → `{added: number}`; `Incoming = {url, source, topic, title, author, summary, content_html, words: number, published_at: number}` (ms).
- `GET /articles?topic=&before=` → `{articles: ArticleRow[]}`; `ArticleRow = {id, url, source, topic, title, author, summary, words, published_at}`; mới nhất trước, tối đa 30, `before` là `published_at`.
- `GET /articles/:id` → `ArticleRow & {content_html}`; 404 `{error:'not_found'}`.
- Handlers: `ingestHandler(deps)`, `listArticlesHandler()`, `getArticleHandler()`.

Bảng: `articles(id TEXT PRIMARY KEY, url TEXT NOT NULL UNIQUE, source, topic, title, author, summary, content_html TEXT NOT NULL, words INTEGER, published_at INTEGER, fetched_at INTEGER)`; index `(topic, published_at)` và `(published_at)`.

- [ ] **Step 1: Viết test** (theo mẫu `api/test/lookup.test.ts`; binding test đặt `INGEST_KEY: 'k'` trong `api/vitest.config.ts`, `now` cố định)
  - `ingest: thiếu INGEST_KEY trên Worker → 404; sai hoặc thiếu Bearer → 401; phiên người dùng không dùng được → 401`
  - `ingest: chèn đúng; đẩy lại và cùng url ở chủ đề khác → added 0, một dòng`
  - `ingest: bỏ mục link http, javascript:, tương đối, espn.com.evil.io; topic/source lạ; quá giới hạn độ dài; các mục tốt trong lô vẫn vào`
  - `ingest: 11 mục → 400`
  - `ingest: xoá bài và không chèn bài cũ hơn ARTICLE_DAYS`
  - `list/get: chưa đăng nhập → 401; lọc topic; before; list không có content_html; id lạ → 404`
- [ ] **Step 2:** `npm test -- articles` trong `api/` → FAIL.
- [ ] **Step 3: Viết migration và handler.** So khoá bằng `crypto.subtle.timingSafeEqual` trên SHA-256 của hai chuỗi. `id` từ `deps.uuid()`. Chèn `INSERT OR IGNORE` và câu `DELETE ... WHERE published_at < ?` trong một `db.batch`. Ingest không qua `requireUser`.
- [ ] **Step 4:** `npm test` và `npm run typecheck` → PASS.
- [ ] **Step 5: Commit** `feat(api): store and serve articles (FR-35)`

### Task 2: Script lấy bài và workflow

**Files:**
- Create: `crawler/package.json`, `crawler/tsconfig.json`, `crawler/src/feeds.ts`, `crawler/src/parse.ts`, `crawler/src/main.ts`, `crawler/test/parse.test.ts`, `crawler/test/main.test.ts`, `.github/workflows/articles.yml`

**Interfaces:**
- Consumes: `Incoming` và `POST /ingest/articles` ở Task 1.
- Produces: `FEEDS: {url: string; source: string; topic: string}[]`; `parseFeed(xml: string, feed: Feed): Incoming[]`; `run(o: {apiBase: string; key: string; fetch: typeof fetch}): Promise<{sent: number; failed: string[]}>`.

14 feed: The Conversation `https://theconversation.com/us/<slug>/articles.atom` với `politics→politics, business→finance, technology→tech, environment→environment, health→health, education→education, arts→culture`; Global Voices `https://globalvoices.org/-/topics/<slug>/feed/` với `politics→politics, technology→tech, environment→environment, health→health, education→education`; `https://www.pcgamer.com/rss/` → `games`; `https://www.espn.com/espn/rss/news` → `sports`.

- [ ] **Step 1: Viết test** với mẫu RSS và Atom ngắn viết tay trong test
  - `RSS: content:encoded trong CDATA, dc:creator, pubDate; lấy tối đa 10 mục mới nhất`
  - `Atom: content type="html" mã hoá được giải mã, nhiều author nối bằng ", ", link rel=alternate`
  - `mục thiếu link, ngày sai, link lạ hoặc content quá 200000 → bỏ; mục khác vẫn còn`
  - `không có toàn văn → content_html '', words 0; summary là chữ thuần, cắt 500`
  - `words đếm theo chữ, không đếm thẻ HTML`
  - `run: một feed lỗi vẫn gửi feed khác và trả failed; lô tối đa 10 bài và không quá 500000 ký tự; gửi Authorization Bearer`
- [ ] **Step 2:** `npm test` trong `crawler/` → FAIL.
- [ ] **Step 3: Viết code.** `XMLParser` với `ignoreAttributes: false`. Gửi `User-Agent: flashcard-crawler`, hết giờ 20 giây mỗi request. `main.ts` đọc `API_BASE`, `INGEST_KEY`; thiếu thì thoát mã 1; `failed` không rỗng cũng thoát mã 1. Không in khoá ra log.
- [ ] **Step 4:** `npm test`, `npm run typecheck` → PASS. Chạy thử tải feed thật, không gửi đi: in số bài mỗi feed (`DRY_RUN=1 node src/main.ts`).
- [ ] **Step 5: Workflow.** `on: schedule: cron '17 23,5,11 * * *'` và `workflow_dispatch`; `permissions: contents: read`; `working-directory: crawler`; Node 24; `npm ci`, `npm test`, `node src/main.ts` với `API_BASE: https://flashcard-api.nqviet.workers.dev`, `INGEST_KEY: ${{ secrets.INGEST_KEY }}`.
- [ ] **Step 6: Commit** `feat(crawler): fetch article feeds three times a day (FR-35)`

### Task 3: Dịch câu

**Files:**
- Modify: `api/src/ai.ts`, `api/src/app.ts`
- Test: `api/test/ai.test.ts`

**Interfaces — Produces:** `POST /translate {sentence}` → `{sentence_vi: string, remaining: number}`; lỗi `bad_request` 400, `ai_limit` 429, `ai_unavailable` 502 (giống `/lookup/ai`). `translateHandler(deps)`.

- [ ] **Step 1: Viết test:** trả bản dịch và trừ một lượt; lần hai lấy cache, không trừ; hết lượt → 429; rỗng hoặc 601 ký tự → 400; model trả JSON hỏng → 502; chưa đăng nhập → 401; câu nằm trong JSON của tin nhắn user, không nằm trong system.
- [ ] **Step 2:** `npm test -- ai` → FAIL.
- [ ] **Step 3: Implement.** Tách phần lấy lượt và chạy model có hết giờ của `aiHandler` thành hàm dùng chung; cache bằng `aiCacheKey('', sentence)`; cắt kết quả theo `MAX_TRANSLATION`.
- [ ] **Step 4:** `npm test`, `npm run typecheck` → PASS (test cũ của `/lookup/ai` không đổi).
- [ ] **Step 5: Commit** `feat(api): translate a sentence (FR-36)`

### Task 4: Danh sách và trang đọc

**Files:**
- Create: `web/src/lib/article.ts`, `web/src/components/ArticleBody.tsx`, `web/src/pages/Read.tsx`, `web/src/pages/Article.tsx`
- Modify: `web/src/lib/api.ts`, `web/src/App.tsx`, `web/src/components/Shell.tsx` (tab "Đọc", đường `/read`), `web/src/styles.css`, `web/test/helpers.tsx`
- Test: `web/test/article.test.ts`, `web/test/read.test.tsx`

**Interfaces:**
- Consumes: hai `GET` ở Task 1.
- Produces:
  - `api.listArticles(topic?: string, before?: number)`, `api.getArticle(id: string)`; `Api` trả thêm lỗi `'gone'` cho 404 (thêm vào `ApiError`).
  - `toNodes(html: string): Node[]`, `type Node = string | {tag: 'p'|'h2'|'h3'|'ul'|'ol'|'li'|'blockquote'|'a'|'em'|'strong'|'br'; href?: string; children: Node[]}`; `pixelUrl(html: string): string | null`.
  - `<ArticleBody nodes={Node[]} words={SavedWord[]} speak={(t: string) => void} />`, bọc trong phần tử có `data-flashcard-reader`.

- [ ] **Step 1: Viết test `article.test.ts`:** bỏ `script`, `style`, `iframe`, `img` và chữ bên trong chúng; `href` `javascript:`/tương đối → còn chữ, mất link; thẻ lạ (`div`, `span`) giữ chữ con; `h1`,`h4`→`h2`,`h3`; `pixelUrl` chỉ nhận `^https://counter\.theconversation\.com/content/\d+/count\.gif`, ảnh khác → null.
- [ ] **Step 2: Viết test `read.test.tsx`:** bốn trạng thái của danh sách; lọc chủ đề được nhớ (`localStorage` `readTopic`); "Tải thêm" dùng `before`; trang bài hiện tác giả, tên nguồn, link gốc, link giấy phép; bài ESPN (content rỗng) hiện tóm tắt và nút "Đọc tại nguồn"; 404 → "Bài đã bị xoá"; từ đã lưu được gạch chân (`<mark>`); nút đọc to gọi `speak` với chữ của đoạn.
- [ ] **Step 3:** `npm test -- article read` trong `web/` → FAIL.
- [ ] **Step 4: Implement.** `DOMParser().parseFromString(html, 'text/html')` rồi duyệt cây. Link ngoài `target="_blank" rel="noopener noreferrer"`. Pixel: `<img referrerPolicy="no-referrer" alt="" width="1" height="1">`. Gạch chân dùng `buildMatcher`/`findMatches` import từ `extension/src/lib/match`; `words` lấy từ Dexie: thẻ chưa xoá, `meaning_source !== 'bo-san'`, không `isKnown`, `stability < 90`. Nút đọc to là `SpeakButton` cạnh mỗi đoạn. Số phút = `ceil(words/200)`, ẩn khi 0. Giấy phép: `global-voices` CC BY 3.0, `conversation` CC BY-ND 4.0, hai nguồn còn lại chỉ ghi "© tên nguồn".
- [ ] **Step 5:** `npm test`, `npm run typecheck`, `npm run build` → PASS.
- [ ] **Step 6: Commit** `feat(web): browse and read articles (FR-35, FR-36)`

### Task 5: Tra từ và dịch câu trong bài

**Files:**
- Create: `web/src/lib/selection.ts`, `web/src/components/LookupPanel.tsx`
- Modify: `web/src/pages/Article.tsx`, `web/src/lib/api.ts`, `web/src/lib/store.ts`, `web/test/helpers.tsx`, `extension/src/content/context.ts`, `extension/src/content/highlight.ts`
- Test: `web/test/reader-lookup.test.tsx`, `web/test/store.test.ts`, `extension/test/context.test.ts`, `extension/test/highlight.test.ts`

**Interfaces:**
- Consumes: `ArticleBody` (Task 4), `/translate` (Task 3), `store.findDuplicate`, `store.addMeanings`.
- Produces:
  - `pickFrom(sel: Selection, root: Element): {kind: 'word'; text: string; sentence: string} | {kind: 'sentence'; text: string} | {kind: 'tooLong'} | null`
  - `api.lookupAi(word, sentence)` → `Reply<AiResult>`; `api.translate(sentence)` → `Reply<{sentence_vi: string; remaining: number}>`; `LookupResult` thêm `ai`.
  - `store.createCard` nhận thêm tuỳ chọn `sourceSentence?, sentenceVi?, sourceUrl?, meaningSource?` (mặc định như cũ).

- [ ] **Step 1: Viết test**
  - `pickFrom`: ≤64 ký tự, một dòng, có chữ Latin → `word` kèm câu (dùng `extractSentence` từ `extension/src/lib/sentence`); 65–600 → `sentence`; >600 hoặc trải hai khối → `tooLong`; ngoài `root` hoặc rỗng → null.
  - `LookupPanel`: hiện nghĩa từ điển trước, AI đưa nghĩa chọn lên đầu nhưng không đổi nghĩa người dùng đã bấm; lưu thẻ đúng `source_sentence`, `sentence_vi`, `source_url`, `meaning_source`; AI lỗi hoặc hết lượt vẫn tự gõ và lưu được; trùng thì cho thêm vào thẻ cũ hoặc tạo mới.
  - Câu: chỉ gọi `translate` khi bấm "Dịch câu"; `tooLong` không gọi API nào.
  - Extension: vùng chọn trong `[data-flashcard-reader]` → `readSelection` trả null; highlight bỏ qua vùng đó.
- [ ] **Step 2:** chạy test ở `web/` và `extension/` → FAIL.
- [ ] **Step 3: Implement.** Bắt `selectionchange` sau khi thả chuột hoặc chạm (debounce 300 ms). Hộp nghĩa: cột cạnh bài từ 900 px, tấm dưới đáy khi hẹp hơn; đóng bằng Esc hoặc nút. Extension: thêm `[data-flashcard-reader]` vào điều kiện bỏ qua và vào `SKIP`.
- [ ] **Step 4:** `npm test`, `npm run typecheck` ở cả `web/` và `extension/`; `npm run build` ở `web/` → PASS.
- [ ] **Step 5: Commit** `feat: look up and translate while reading (FR-36)`

### Task 6: Tài liệu và chạy thật

**Files:**
- Modify: `docs/frd.md` (FR-35, FR-36, API, bảng `articles`, ngày quyết định), `docs/screens.md` (A14, A15), `AGENTS.md` (mục 3 thêm `crawler/`; mục 5 ngoại lệ 24/12/2026; mục 7 lệnh của `crawler/`), `web/src/pages/Guide.tsx` (mục đọc bài), `web/src/pages/Privacy.tsx` (pixel The Conversation gửi IP; câu được gửi khi bấm dịch), `api/DEPLOY.md` (`INGEST_KEY`)
- Test: `web/test/help-pages.test.tsx`

- [ ] **Step 1:** Cập nhật tài liệu và hai trang; `npm test` ở `web/` → PASS. Commit `docs: article reading (FR-35, FR-36)`.
- [ ] **Step 2: Hỏi chủ dự án**, rồi: chạy migration `0009` trên D1 thật; chủ dự án tự đặt `INGEST_KEY` (`npx wrangler secret put INGEST_KEY` và Settings → Secrets → Actions trên GitHub); deploy `api/`, `web/`; merge và push vào `main`.
- [ ] **Step 3:** Chạy tay workflow "articles". Đạt khi job xanh và mỗi chủ đề có bài trên web. Feed bị trang nguồn chặn máy chủ GitHub thì báo chủ dự án.
- [ ] **Step 4:** Kiểm tay trên điện thoại: đọc một bài, lưu một từ, dịch một câu.

**Lệch so với spec:** spec đặt việc chạy thử workflow lên đầu. Workflow chỉ chạy tay được khi đã ở `main`, nên kế hoạch thay bằng chạy thử script trên máy (Task 2, Step 4) và chạy thật ở Task 6.
