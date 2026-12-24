# Đọc bài báo theo chủ đề (FR-35, FR-36): thiết kế

Ngày 24/12/2026. Trạng thái: **đã duyệt**.

## Mục đích

Luyện đọc bài tiếng Anh dài ngay trong web, kể cả trên điện thoại (PWA), bôi đen để hiểu và lưu từ.

## Mục tiêu và không làm

- FR-35: máy chủ lấy bài 3 lần mỗi ngày từ nguồn cho phép đăng lại toàn văn; web liệt kê theo chủ đề, ghi nguồn; bài quá N ngày bị xoá.
- FR-36: đọc toàn văn; bôi đen từ, cụm từ để xem nghĩa và lưu thẻ; bôi đen câu để xem bản dịch.
- Không làm: tự cào HTML của trang báo, lưu ảnh, đẩy thông báo bài mới, chấm độ khó bài, gọi AI trong cron.
- Coi là thất bại: đăng lại bài trái giấy phép, cron làm hỏng nhắc ôn, tốn lượt AI khi người dùng không bấm.

## Ràng buộc

- Gói free: Workers 10 ms CPU mỗi request, D1 tối đa 50 truy vấn mỗi request, 500 MB, 100.000 dòng ghi mỗi ngày.
- GitHub Actions: miễn phí với repo công khai; giờ chạy theo lịch có thể trễ; repo công khai không có hoạt động 60 ngày thì lịch bị tắt.
- Nội dung feed là dữ liệu không tin cậy, không bao giờ đưa vào `innerHTML`.
- Luật ở `AGENTS.md` mục 4 giữ nguyên. Đang ở giai đoạn 2, đây là ngoại lệ làm sớm, phải ghi vào `AGENTS.md` mục 5 và `docs/frd.md` trong cùng thay đổi.

## Phương án

| Phương án | Được | Mất |
| --- | --- | --- |
| A. Cron Workers, lưu D1 | Không thêm hạ tầng | 10 ms CPU, mỗi lần chỉ xử lý một feed ít bài, chung Worker với nhắc ôn |
| **B. GitHub Actions lấy bài, đẩy vào API (đã chọn)** | Không lo CPU khi tách feed, lấy nhiều bài, không đụng cron nhắc ôn | Thêm khoá bí mật và nơi chạy; giờ chạy có thể trễ |
| C. Lấy trang báo khi mở, không lưu | Nhiều nguồn | Bản quyền, paywall, tách nội dung dễ sai |

Ban đầu chọn A, đổi sang B ngày 24/12/2026 vì A lấy được ít bài và có thể ảnh hưởng nhắc ôn.

## Nguồn

Đã tải thử ngày 24/12/2026.

| Chủ đề | The Conversation (`/us/<slug>/articles.atom`) | Global Voices (`/-/topics/<slug>/feed/`) | Khác |
| --- | --- | --- | --- |
| Chính trị | `politics` | `politics` | |
| Tài chính | `business` | | |
| Công nghệ và khoa học | `technology` | `technology` | |
| Môi trường | `environment` | `environment` | |
| Sức khoẻ | `health` | `health` | |
| Giáo dục | `education` | `education` | |
| Văn hoá | `arts` | | |
| Game | | | `https://www.pcgamer.com/rss/` (toàn văn) |
| Thể thao | | | `https://www.espn.com/espn/rss/news` (chỉ tóm tắt) |

Tổng 14 feed, khai báo cứng trong code.

| Nguồn | Điều kiện phải giữ |
| --- | --- |
| Global Voices (CC BY, theo ghi chú trong feed) | Tên tác giả, tên nguồn, link bài gốc, link giấy phép. Nhiều bài đăng lại từ đối tác, điều kiện có thể khác |
| The Conversation (CC BY-ND 4.0) | Không sửa chữ; tên tác giả và nguồn; link bài gốc; giữ pixel đếm lượt xem; không đăng lại toàn bộ bài một cách hệ thống |
| PC Gamer | Không thấy giấy phép cho đăng lại; điều khoản chưa đọc. Ghi nguồn và link bài gốc |
| ESPN | Chỉ hiện tiêu đề, tóm tắt, nút "Đọc tại nguồn" |

**Rủi ro chủ dự án đã nhận (24/12/2026):** dùng The Conversation dù bản tự động có thể bị coi là đăng lại có hệ thống, vì app nội bộ, không thu phí. PC Gamer còn rủi ro cao hơn vì không có giấy phép mở (chờ xác nhận khi duyệt bản này).

Mỗi lần chạy lấy tối đa 10 bài mới nhất mỗi feed. Với The Conversation, mức này gần như là toàn bộ bài của một mục.

## Lấy và xoá bài

- Workflow `.github/workflows/articles.yml` chạy lúc `17 23,5,11 * * *` UTC (khoảng 06:17, 12:17, 18:17 giờ Việt Nam), có nút chạy tay.
- Script Node trong `crawler/` tải 14 feed, tách mục (tiêu đề, link, tác giả, ngày, tóm tắt, HTML toàn văn) bằng một thư viện XML, rồi gửi theo lô tối đa 10 bài tới `POST /ingest/articles`.
- Link phải là `https` và đúng tên miền của nguồn. Nội dung trên 200.000 ký tự thì bỏ bài. Bỏ mục cũ hơn N ngày.
- Một feed lỗi thì ghi log, các feed khác vẫn chạy, và workflow báo đỏ.
- Worker chèn bằng `INSERT OR IGNORE` theo URL và xoá bài có `published_at` cũ hơn N ngày trong cùng request. N là biến `ARTICLE_DAYS`, mặc định 14.
- Cron nhắc ôn của Workers không đổi.

## Bảo mật khi đẩy bài

- `POST /ingest/articles` chỉ nhận `Authorization: Bearer <INGEST_KEY>`. Khoá nằm trong secret của Workers và secret của GitHub Actions, không nằm trong repo hay log. Chủ dự án tự đặt khoá ở cả hai nơi.
- Thiếu khoá trên Worker thì endpoint trả 404.
- Khoá này chỉ thêm được bài, không đọc hay sửa dữ liệu người dùng. Worker vẫn kiểm lại link, độ dài và chủ đề.

## Dữ liệu

Migration mới `0009_articles.sql`:

`articles(id, url UNIQUE, source, topic, title, author, summary, content_html, words, published_at, fetched_at)`, index `(topic, published_at)` và `(published_at)`.

Bài dùng chung, không có dữ liệu người dùng, nên `DELETE /me` không đổi.

## API

Trừ `/ingest/articles`, ba endpoint sau yêu cầu đăng nhập và thành viên như các endpoint khác.

- `POST /ingest/articles {articles}`: tối đa 10 bài, dùng khoá riêng như trên.
- `GET /articles?topic=&before=`: tối đa 30 bài mới nhất, không kèm nội dung.
- `GET /articles/:id`: một bài đầy đủ; 404 nếu đã xoá.
- `POST /translate {sentence}`: 1–600 ký tự, gọi AI, **tính một lượt**, cache trong `ai_cache`, cùng giới hạn 15 giây. Câu tách khỏi chỉ dẫn trong prompt.

`/lookup` và `/lookup/ai` dùng lại, không đổi.

## Web

- A14 `#/read`: lọc theo chủ đề (nhớ trên thiết bị), mỗi bài có tiêu đề, nguồn, ngày, số phút đọc. Đủ bốn trạng thái. Thêm mục "Đọc" vào điều hướng.
- A15 `#/read/:id`: toàn văn, chân bài ghi tác giả, nguồn, link gốc, giấy phép.
- Hiển thị: `DOMParser`, chỉ dựng lại đoạn, tiêu đề, danh sách, trích dẫn, link `http(s)` bằng phần tử React chứa text. Bỏ script, style, iframe, ảnh. Ngoại lệ duy nhất: pixel `counter.theconversation.com`.
- Bôi đen tối đa 64 ký tự: hộp nghĩa dùng `/lookup`, bấm "Hỏi AI" mới gọi `/lookup/ai` (đổi khi soát, để bôi đen không tốn lượt) với câu chứa từ (tối đa 300 ký tự); lưu thẻ qua kho cục bộ như thẻ thêm tay, kèm câu gốc, bản dịch câu và link bài gốc. Dài hơn, tới 600 ký tự: nút "Dịch câu", bấm mới gọi. Dài hơn nữa: báo chọn ngắn lại.
- Sửa được nghĩa trước khi lưu; AI lỗi hoặc hết lượt vẫn lưu được (FR-05).
- Extension chạy trên mọi trang nên sẽ hiện popup thứ hai: bản mới bỏ qua vùng chọn nằm trong `[data-flashcard-reader]`. Bản cài cũ vẫn hiện icon, chấp nhận.

## Tính năng kèm theo (đề xuất, chờ duyệt)

- Gạch chân từ đã lưu trong bài, tính trên máy.
- Nút đọc to từng đoạn bằng Web Speech API.

Để sau: nút "Giữ bài" để đọc khi mất mạng.

## Đi kèm

Cập nhật trang Hướng dẫn, trang quyền riêng tư (pixel của The Conversation gửi IP người đọc), `docs/frd.md`, `docs/screens.md`, `AGENTS.md`.

## Kiểm thử

Tách feed (mẫu thật, mục hỏng, link lạ), khoá của `/ingest/articles` (thiếu, sai), chống trùng và xoá theo N ngày, phân quyền các endpoint, giới hạn lượt của `/translate`, lọc HTML (script, `javascript:`, ảnh lạ).

**Làm đầu tiên:** chạy thử workflow tải cả 14 feed, vì trang báo có thể chặn máy chủ của GitHub (cần push, hỏi trước).

## Để người làm tự quyết

Tên file, bố cục chi tiết, thư viện XML, cách đặt hộp nghĩa trên màn hẹp.
