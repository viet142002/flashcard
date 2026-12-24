# AGENTS.md — App flashcard từ vựng (extension, web, Android)

Luật làm việc cho mọi agent và người sửa code trong repo này. Đọc hết trước khi sửa.

## 1. Nguồn sự thật

1. `docs/frd.md`: yêu cầu, dữ liệu, API, kế hoạch.
2. `docs/screens.md`: màn hình E1–E5, A1–A13 (bản nháp).
3. `docs/mockup.html`: tham chiếu giao diện, mở bằng trình duyệt.

- Docs thắng mockup. Tài liệu FRD thắng bản nháp màn hình.
- Docs thiếu, mâu thuẫn hoặc mơ hồ: **dừng và hỏi**, không tự đoán. Xem mục 8.
- Quyết định mới phải được ghi vào docs trong cùng thay đổi với code.

## 2. Phạm vi

Một người làm ngoài giờ, dưới 10 người dùng nội bộ, chi phí **0 đồng**.

**Không làm** trong bản đầu: iPhone native, ngôn ngữ ngoài Anh–Việt, phụ đề video, thu phí, trình duyệt ngoài Chrome và Edge, tên miền riêng, tự lưu mật khẩu.

Không thêm dịch vụ nào yêu cầu thẻ thanh toán.

## 3. Công nghệ đã chốt

| Phần | Dùng | Thư mục (đề xuất) |
| --- | --- | --- |
| API | Cloudflare Workers, TypeScript, Hono, D1 | `api/` |
| Extension | TypeScript, Manifest V3, popup trong Shadow DOM | `extension/` |
| Web | React, TypeScript, Vite, IndexedDB (Dexie), `ts-fsrs` | `web/` |
| Lấy bài báo | Node 24 (chạy thẳng `.ts`), `fast-xml-parser`, GitHub Actions | `crawler/` |
| Android | Flutter, `drift` (giai đoạn 3, chưa làm) | `app/` |
| Lịch ôn | FSRS, tính ở client | |
| Phát âm | Web Speech API; `flutter_tts` trên Android | |
| Nhắc ôn | `flutter_local_notifications` | |

Đổi công nghệ hoặc thêm dependency lớn: hỏi trước.

## 4. Luật bất biến

Vi phạm bất kỳ mục nào là lỗi chặn merge.

### Bảo mật và riêng tư
- `user_id` chỉ lấy từ phiên đăng nhập, không bao giờ từ body hay query. Mọi truy vấn dữ liệu người dùng lọc theo nó.
- `review_states` và `review_logs` có `user_id` do server chép từ chủ thẻ khi nhận push (không lấy từ client), để pull và đếm dùng index. Vẫn phải kiểm tra thẻ thuộc người dùng trước khi ghi.
- Khoá bí mật chỉ nằm trong secret của Workers. Không có trong extension, app, repo, log.
- Extension chỉ gửi từ và câu chứa từ, và chỉ khi tra.
- Không kích hoạt trong ô nhập liệu, ô mật khẩu, trang người dùng đã tắt.
- Câu gốc là dữ liệu không tin cậy: giới hạn độ dài, tách khỏi chỉ dẫn trong prompt, chỉ hiển thị dạng text (không `innerHTML`).
- Giới hạn tần suất 300 request mỗi phút theo người dùng (binding `RATE_LIMITER`), hạn mức AI theo ngày (mặc định 50) và danh sách email kiểm ở mọi request.
- Chỉ email đã xác minh và có trong danh sách trên Worker mới tạo được tài khoản.
- CSV/TSV xuất ra phải vô hiệu hoá ô bắt đầu bằng `=`, `+`, `-`, `@`.
- `DELETE /me` xoá toàn bộ dữ liệu của người dùng. Thêm bảng mới có dữ liệu người dùng thì cập nhật nó.

### Dữ liệu và đồng bộ
- `id` là UUID tạo ở client.
- Xoá thẻ, bộ là xoá mềm qua `deleted_at`.
- Client ghi SQLite trước, xếp hàng đợi, đẩy theo lô tối đa 20 mục.
- Xung đột thẻ: `updated_at` mới hơn thắng. `review_logs` chỉ thêm.
- Mốc pull là `seq` do server gán, không dùng giờ client.
- Mọi thẻ thuộc một bộ; server tạo bộ "Chung" cùng tài khoản, không cho xoá.
- Push lại cùng một lô không được tạo bản ghi trùng.
- Đổi schema D1 hoặc drift chỉ qua file migration mới. Không sửa migration đã chạy. Migration không được làm mất dữ liệu.
- API không được phá client cũ: extension cài dạng load unpacked nên không tự cập nhật.

### Hạn mức free (reset 00:00 UTC)
- Workers 100.000 request; D1 5 triệu dòng đọc, 100.000 dòng ghi, 500 MB; Workers AI 10.000 neuron.
- AI tối đa `users.ai_limit` lượt mỗi người mỗi ngày (mặc định 50), luôn kiểm tra `ai_cache` trước.
- Không quét toàn bảng trong request; truy vấn phải có index.
- Nạp từ điển phải chia nhiều ngày.

### Tra từ và AI
Thứ tự: chuẩn hoá về dạng gốc → `dictionary` → `ai_cache` → AI (nếu còn lượt) → từ điển → ô tự gõ.
- `POST /lookup` trả ngay từ điển và cache; chỉ `POST /lookup/ai` gọi AI và tính lượt.
- Cả chuỗi nhà cung cấp AI dùng chung giới hạn 15 giây.
- Gặp 429: đánh dấu nhà cung cấp hết đến giờ reset và bỏ qua.
- Bản đầu chỉ bật Workers AI với `@cf/google/gemma-4-26b-a4b-it`, luôn gửi `chat_template_kwargs: {"enable_thinking": false}` (bật suy luận thì chậm hơn nhiều và tốn gấp 3 neuron). Gemini tắt mặc định.
- JSON của AI sai định dạng thì bỏ qua, hiện nghĩa từ điển.
- Người dùng luôn sửa hoặc tự gõ được nghĩa. AI lỗi không được chặn việc lưu thẻ.
- Ghi nguồn từ điển theo giấy phép.

### Hành vi sản phẩm
- Popup mở trong 300 ms; nghĩa từ điển dưới 1 giây; AI tối đa 15 giây.
- AI trả về sau không được đổi lựa chọn người dùng đã bấm.
- Gõ lại, trắc nghiệm, nghe chỉ đổi lịch thẻ đến hạn (đúng = Được, sai = Quên).
- Tối đa 20 thẻ mới mỗi ngày (mặc định, người dùng đổi được 0–100); thẻ ôn lại không giới hạn.
- Chuỗi ngày tính theo giờ thiết bị, cần ôn ít nhất một thẻ.
- Giao diện tiếng Việt, sáng/tối theo hệ thống.
- Màn có dữ liệu đủ 4 trạng thái: tải, trống, lỗi, bình thường.
- Xoá luôn hỏi lại; xoá một thẻ cho hoàn tác 5 giây.
- Web từ 900 px dùng thanh bên; hẹp hơn và app dùng thanh dưới.
- Lấy ý tưởng bố cục từ Quizlet; không sao chép màu, tên, logo, biểu tượng.

## 5. Giai đoạn và cổng chuyển

Chỉ làm giai đoạn hiện tại. Không sang giai đoạn sau khi chưa đạt cổng và chủ dự án chưa xác nhận.

Ngoại lệ đã duyệt 15/12/2026: Gõ lại từ, trắc nghiệm (giai đoạn 4) và kiểu Nghe được làm sớm trên web. Ngày 17/12/2026: nhập/xuất (FR-15) trên web cũng được làm sớm. Ngày 21/12/2026: game Gõ chữ (FR-20) trên web. Ngày 22/12/2026: nâng cấp hình ảnh, âm thanh và kỷ lục cho game này. Ngày 23/12/2026: PWA cho web (FR-21) làm trước app Android; làm sớm cảnh báo trùng (FR-07), ôn theo bộ, hoàn tác, thống kê, chọn số thẻ mới (FR-22 đến FR-25), xoá tài khoản (FR-16) và giới hạn tần suất. Cùng ngày: nhắc ôn (FR-14) trên web bằng Web Push, trước app Android, tô từ đã lưu trên trang (FR-29), lật thẻ chiều Việt sang Anh (FR-30) mức nhớ mục tiêu (FR-31) và đánh dấu đã thuộc (FR-32). Ngày 24/12/2026: trang Giới thiệu (FR-33) và Hướng dẫn (FR-34) trên web. Cùng ngày: đọc bài báo theo chủ đề và tra từ khi đọc (FR-35, FR-36). Giai đoạn hiện tại vẫn là 2 cho đến khi ghi nhật ký qua cổng.

**Giai đoạn hiện tại: 2**

| GĐ | Nội dung | Cổng (xong khi) |
| --- | --- | --- |
| 0 | So 2–3 model AI trên 50 câu thật; đo độ phủ từ điển skypediacode, nạp thử D1 | Chọn được model, đo neuron mỗi lượt, biết độ phủ và giấy phép từ điển |
| 1 | API (gồm sync push/pull), đăng nhập, tra từ, extension lưu thẻ | Lưu được thẻ từ trang bất kỳ |
| 2 | Web React (IndexedDB, đồng bộ): danh sách thẻ, lật thẻ, FSRS, phát âm | Ôn hằng ngày được trên web |
| 3 | Android, offline, nhắc ôn | Ôn khi tắt mạng rồi đồng bộ đúng |
| 4 | Gõ lại từ, trắc nghiệm, nhập/xuất | Đạt FR-10, FR-11, FR-15 |
| 5 | Giới hạn lượt, quyền riêng tư, xoá tài khoản, phát hành | Một người khác cài và dùng được |

Luật bảo mật ở mục 4 áp dụng từ giai đoạn 1, không đợi giai đoạn 5.

Qua cổng khi: tiêu chí nghiệm thu FR của giai đoạn đã kiểm tra thật, test xanh, tính năng giai đoạn trước vẫn chạy, docs đã cập nhật, đã ghi nhật ký ở mục 9.

## 6. Quy trình mỗi thay đổi

1. Xác định mã FR hoặc mã màn hình. Không có mã: hỏi trước khi làm.
2. Đọc code liên quan và mọi nơi gọi tới nó.
3. Sửa nhỏ nhất đủ giải quyết. Không thêm tính năng, abstraction "để sau".
4. Sửa lỗi: tái hiện bằng test trước, sửa nguyên nhân gốc.
5. Đổi API hoặc schema: cập nhật cả `api/`, `extension/`, `app/` và docs.
6. Chạy kiểm tra, rồi mới báo xong. Bước nào bỏ qua hoặc lỗi thì nói rõ.

Hỏi trước khi: deploy, chạy migration trên D1 thật, xoá dữ liệu, đổi secret, commit, push.

## 7. Kiểm tra bắt buộc

Lệnh thật, chạy trong thư mục của từng phần. Phần chưa dựng thì còn ghi "dự kiến".

| Phần | Lệnh dự kiến |
| --- | --- |
| `api/` | `npm run typecheck`, `npm test` |
| `extension/` | `npm run typecheck`, `npm test`, `npm run build` (build cần `config.json` và `key.pub`) |
| `web/` | `npm run typecheck`, `npm test`, `npm run build` |
| `crawler/` | `npm run typecheck`, `npm test` |
| `app/` (giai đoạn 3) | `flutter analyze`, `flutter test` |

Bắt buộc có test cho: phân quyền theo `user_id`, đồng bộ và xung đột, FSRS, thứ tự fallback tra từ, giới hạn lượt AI và 20 thẻ mới, lọc ô CSV.

## 8. Điểm chưa chốt trong docs

Chốt trước giai đoạn ghi bên cạnh. Chốt xong thì sửa docs và xoá dòng.

- Trước giai đoạn 3: thế nào là "web và extension đã ổn định" để bắt đầu làm mobile.

## 9. Nhật ký giai đoạn

Mỗi lần qua cổng thêm một dòng: ngày, giai đoạn, cách đã kiểm tra, việc còn nợ.

- 2026-12-09, GĐ 0 đạt: chọn Gemma 4 (41/50 đúng, chấm sơ; 3,42 neuron/lượt). Từ điển skypediacode: 50/50 từ gốc có nghĩa, 85% từ trong câu tra đúng nguyên dạng, nạp đủ mất 3 ngày D1. Nợ: nạp từ điển đầy đủ lên D1 thật; prompt cần để model tự dịch sát câu; DB nháp `flashcard-spike` trên Cloudflare còn đó; to-sql thiếu tham số số dòng thì ghi 0 dòng; nạp SQL hai lần sẽ trùng dòng.
- 2026-12-09, GĐ 1 đạt (chủ dự án xác nhận): API trên `flashcard-api.nqviet.workers.dev` (55 test), extension nạp Chrome (98 test). D1 thật có 1 người dùng, bộ "Chung", 1 thẻ nguồn AI, 1 `review_state`. Chưa kiểm tay: ba loại trang, Hoàn tác, kiểu Tự động, lưu khi mất mạng, Edge. Nợ: nạp từ điển file 002, 003 (mới có 45.000 trên 117.214 mục); cảnh báo trùng (FR-07); `GET /decks`; kiểm `nonce`; xoá DB nháp `flashcard-spike`; các lỗi nhỏ đã ghi trong sổ review 1A, 1B (tên bảng `constructor` trả 500, `/lookup` chưa kiểm người dùng còn tồn tại, hoàn tác lỗi không báo, 429 hiện "Lỗi máy chủ", chưa giới hạn độ dài ô nhập, query URL có thể chứa token). Nhánh `phase0`, `phase1` chưa merge vào `master`.
