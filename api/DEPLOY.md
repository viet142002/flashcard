# Đưa API lên Cloudflare

Mọi bước tạo tài nguyên hoặc đặt secret do chủ dự án chạy. Agent không tự chạy các lệnh dưới đây khi chưa hỏi từng bước.
Chạy trong thư mục `api/`. Không để file `.env` của `spike/phase0/` vào đây: wrangler sẽ đọc nó và dùng nhầm token.

## 1. Google OAuth client (chủ dự án)

1. `console.cloud.google.com` → APIs & Services → Credentials → Create credentials → OAuth client ID → loại **Web application**.
2. Chép Client ID, điền vào `vars.GOOGLE_CLIENT_IDS` trong `wrangler.jsonc` (nhiều ID thì cách nhau bằng dấu phẩy). Client ID không phải bí mật.
3. Redirect URI của extension thêm ở kế hoạch 1B, khi đã có ID extension cố định.

## 2. Database

```powershell
npx wrangler d1 create flashcard
```

Chép `database_id` vào `wrangler.jsonc`, rồi áp dụng migration:

```powershell
npx wrangler d1 migrations apply flashcard --remote
```

## 3. Secret (gõ giá trị vào dấu nhắc, không dán vào chat)

Tạo chuỗi ngẫu nhiên cho phiên đăng nhập và chép nó:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

```powershell
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ALLOWED_EMAILS
npx wrangler secret put ADMIN_EMAILS
```

`ALLOWED_EMAILS` là danh sách email được đăng ký, cách nhau bằng dấu phẩy. Để trống thì đóng đăng ký.

`ADMIN_EMAILS` (cùng định dạng) là admin: đăng nhập được và thấy màn Quản trị trên web để mời, khoá và đặt lượt AI. Người được mời ở đó không cần thêm vào `ALLOWED_EMAILS`.

Nhắc ôn (Web Push) cần một cặp khoá. Chạy một lần sau khi đã deploy, khoá riêng không hiện ra màn hình:

```powershell
node scripts/vapid.mjs
```

Chạy lại thì mọi thiết bị đã bật nhắc phải bật lại.

Lấy bài báo (FR-35) cần khoá `INGEST_KEY`, cùng một giá trị ở hai nơi: secret của Workers và secret `INGEST_KEY` của GitHub (Settings → Secrets and variables → Actions). Tạo giá trị bằng lệnh `node -e` ở trên.

```powershell
npx wrangler secret put INGEST_KEY
```

## 4. Nạp từ điển

Sinh các file SQL (chạy được ngoại tuyến, ra 3 file khoảng 12 MB):

```powershell
node scripts/load-dictionary.ts ../spike/phase0/data/skypedia.jsonl ../spike/phase0/data/dict-sql 45000
```

Thử 5.000 dòng trước:

```powershell
node -e "const fs=require('fs');const d='../spike/phase0/data/dict-sql/';fs.writeFileSync(d+'trial.sql',fs.readFileSync(d+'dictionary-001.sql','utf8').split('\n').slice(0,5000).join('\n')+'\n')"
npx wrangler d1 execute flashcard --remote --file=../spike/phase0/data/dict-sql/trial.sql
```

Đọc `Rows written` trong kết quả: kỳ vọng khoảng 5.000. Nếu gần 10.000 thì dừng và báo, vì bảng `WITHOUT ROWID` không có tác dụng như dự tính.

Nếu đúng, nạp mỗi ngày một file (mỗi file tối đa 45.000 dòng ghi trên tổng hạn mức 100.000):

```powershell
npx wrangler d1 execute flashcard --remote --file=../spike/phase0/data/dict-sql/dictionary-001.sql
npx wrangler d1 execute flashcard --remote --file=../spike/phase0/data/dict-sql/dictionary-002.sql
npx wrangler d1 execute flashcard --remote --file=../spike/phase0/data/dict-sql/dictionary-003.sql
```

Chạy lại một file không gây trùng dòng (`INSERT OR REPLACE`) nhưng vẫn tốn dòng ghi.
Kiểm tra số dòng: `npx wrangler d1 execute flashcard --remote --command "select count(*) from dictionary"` (kỳ vọng 117.214).

## Đổi hạn mức AI của một người

Cách thường: màn Quản trị trên web. Lệnh dưới dùng khi chưa có admin.

Mặc định 50 lượt/ngày, lưu ở `users.ai_limit`, có hiệu lực ngay, không cần deploy. Đặt 0 để tắt AI cho người đó.

```powershell
npx wrangler d1 execute flashcard --remote --command "update users set ai_limit = 200 where email = '<email>'"
```

## 5. Deploy và thử

```powershell
npx wrangler deploy
```

Wrangler in địa chỉ dạng `https://flashcard-api.<tên>.workers.dev`. Thử:

```powershell
Invoke-RestMethod https://flashcard-api.<tên>.workers.dev/health
```

Kết quả đúng là `ok : True`. Đăng nhập Google thật được thử ở kế hoạch 1B, khi extension có ID cố định để xin ID token.

Sau khi thêm origin của extension hoặc web, điền `vars.ALLOWED_ORIGINS` (cách nhau bằng dấu phẩy) và deploy lại.

## Cập nhật bản đang chạy

Chạy migration trước, deploy sau: code mới đọc cột mà migration thêm vào.

```powershell
npx wrangler d1 migrations apply flashcard --remote
```

```powershell
npx wrangler deploy
```

Sau API thì deploy web, rồi mới phát hành extension (extension mới gọi `GET /decks`).

`ALLOWED_EMAILS` được kiểm ở mọi request: bỏ một email khỏi danh sách là phiên đang mở của người đó mất hiệu lực ngay. Danh sách trống là khoá tất cả.

Giới hạn tần suất dùng binding `RATE_LIMITER` trong `wrangler.jsonc` (300 request mỗi 60 giây, đếm riêng theo từng điểm Cloudflare).
