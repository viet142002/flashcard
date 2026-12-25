# App flashcard từ vựng: Phân tích, FRD và thiết kế kỹ thuật

Dec 9, 2026 · @Nguyễn Quốc Việt

## Tổng quan

Xây một bộ ba gồm extension, web và app Android để lưu từ khi đang đọc web rồi ôn lại. Mục tiêu chi phí là 0 đồng, chạy trên gói free của Cloudflare.

| Hạng mục | Quyết định |
| --- | --- |
| Nghĩa của từ | AI dịch theo câu; hết hạn mức thì dùng từ điển Anh–Việt nhiều nghĩa; luôn cho sửa hoặc tự gõ |
| Nền tảng | Extension cho Chrome và Edge, web, app Android |
| Công nghệ | React cho web, Flutter cho Android; Cloudflare cho backend |
| Kiểu ôn | Lật thẻ với lặp ngắt quãng, gõ lại từ, trắc nghiệm, nghe phát âm |
| Dữ liệu thẻ | Từ, nghĩa, phiên âm, ví dụ, câu gốc, link trang, bộ thẻ, tag |
| Bản đầu cần có | Ôn offline, nhắc ôn hằng ngày, nhập/xuất CSV và Anki, người được mời đăng ký được (nội bộ, dưới 10 người) |

Ngoài phạm vi bản đầu: iPhone native, ngôn ngữ khác ngoài Anh–Việt, phụ đề video, thu phí. (Chia sẻ bộ thẻ được đưa vào ngày 23/12/2026, FR-27.)

## Phân tích

Dự án làm được với 0 đồng cho nhóm nhỏ; giới hạn chặt nhất là hạn mức AI dùng chung cho mọi người đăng ký.

### Người dùng và luồng chính

- **Chủ dự án:** dùng hằng ngày, theo dõi hạn mức.
- **Người đăng ký:** chỉ thấy thẻ của mình.

1. Bôi đen từ trên trang web.
2. Extension hiện nghĩa theo câu chứa từ.
3. Chọn nghĩa, sửa nếu cần, chọn bộ thẻ, bấm Lưu.
4. Mở web hoặc app, thẻ đã đồng bộ.
5. Ôn các thẻ đến hạn; app nhắc mỗi ngày.

### Giới hạn gói free

| Dịch vụ | Hạn mức mỗi ngày | Khi vượt |
| --- | --- | --- |
| Workers | 100.000 request ([nguồn](https://www.cloudhim.com/cloudflare/cloudflare-workers-free-plan-limits)) | API ngừng nhận đến hôm sau |
| D1 | 5 triệu dòng đọc, 100.000 dòng ghi; tối đa 500 MB mỗi database ([nguồn](https://signops.dev/blog/cloudflare-d1-free-tier-limits/)) | Truy vấn bị từ chối |
| Workers AI | 10.000 neuron ([Cloudflare](https://developers.cloudflare.com/workers-ai/platform/pricing/)) | Yêu cầu AI thất bại |

Hạn mức reset lúc 00:00 UTC, tức 07:00 giờ Việt Nam.

**Đã đo ở giai đoạn 0:** model chọn là `@cf/google/gemma-4-26b-a4b-it`, tắt suy luận (`chat_template_kwargs: {"enable_thinking": false}`). Trung bình 3,42 neuron mỗi lượt, tức khoảng 2.900 lượt/ngày; mất 1,4 s ở mức trung vị, 3 trên 50 lượt quá 5 giây. Trên 50 câu thật chọn đúng 41 câu (chấm sơ). `qwen3-30b-a3b-fp8` đã bị Cloudflare gỡ. Chi tiết: `spike/phase0/RESULT.md`.

### Rủi ro và chi phí ẩn

| Vấn đề | Cách xử lý |
| --- | --- |
| Vài người dùng nhiều làm hết hạn mức AI | Giới hạn mỗi người theo ngày (`users.ai_limit`, mặc định 50), cache kết quả, fallback từ điển |
| Chrome Web Store thu [phí đăng ký một lần 5 USD](https://blog.chromium.org/search/label/developer%20dashboard?amp=1) | Nội bộ dưới 10 người: gửi bản build để load unpacked, không tốn phí |
| Android yêu cầu [xác minh nhà phát triển](https://support.google.com/android-developer-console/answer/16561738?hl=en), đã áp dụng ở một số nước gồm Thái Lan | Tài khoản hạn chế miễn phí cho [tối đa 20 thiết bị](https://www.medianama.com/2025/08/223-google-blocks-android-apk-sideloading-2026/); đủ cho nhóm dưới 10 người |
| Cho đăng ký nghĩa là giữ dữ liệu người khác (câu gốc, link) | Có trang quyền riêng tư, nút xoá tài khoản, chỉ gửi dữ liệu khi tra từ (bấm icon, hoặc tự động nếu người dùng bật) |

## Yêu cầu (FRD)

Bản đầu hoàn thành khi mọi yêu cầu mức P0 đạt tiêu chí nghiệm thu; P1 làm ngay sau đó.

| Mã | Yêu cầu | Tiêu chí nghiệm thu | Mức |
| --- | --- | --- | --- |
| FR-01 | Đăng nhập bằng Google | Extension, web, app cùng một tài khoản thấy cùng dữ liệu | P0 |
| FR-02 | Tra từ khi bôi đen | Popup có từ, phiên âm, các nghĩa, ví dụ; mở theo một trong hai kiểu ở mục Hiển thị popup | P0 |
| FR-03 | AI chọn nghĩa theo câu | Nghĩa đúng ngữ cảnh được đưa lên đầu và gắn nhãn AI | P0 |
| FR-04 | Fallback từ điển | AI lỗi, hết hạn mức hoặc quá 15 giây thì hiện nghĩa từ điển | P0 |
| FR-05 | Sửa hoặc tự gõ nghĩa | Lưu được thẻ kể cả khi không tra ra từ | P0 |
| FR-06 | Lưu thẻ | Lưu từ, nghĩa đã chọn, câu gốc và bản dịch câu (nếu có), link, bộ thẻ, tag | P0 |
| FR-07 | Cảnh báo trùng | Trùng khi cùng từ gốc (không phân biệt hoa thường) trên mọi bộ của người dùng; cho thêm nghĩa vào thẻ cũ hoặc tạo thẻ mới. Thêm vào thẻ cũ chỉ thêm nghĩa chưa có, giữ bộ, tag, câu gốc và lịch ôn của thẻ cũ. Ở web, khi chưa tra từ điển thì so theo đúng chữ đã gõ | P1 |
| FR-08 | Quản lý thẻ | Tìm, sửa, xoá, lọc theo bộ và tag | P0 |
| FR-09 | Lật thẻ và lặp ngắt quãng | Chấm Quên, Khó, Được, Dễ; lịch ôn cập nhật ngay | P0 |
| FR-10 | Gõ lại từ | Không phân biệt hoa thường, chỉ ra chỗ sai | P1 |
| FR-11 | Trắc nghiệm | 4 đáp án lấy từ các thẻ khác; cần ít nhất 4 thẻ | P1 |
| FR-12 | Nghe phát âm | Đọc từ và câu ví dụ bằng giọng của thiết bị | P0 |
| FR-13 | Ôn offline | App Android ôn được khi mất mạng, tự đồng bộ khi có mạng | P0 |
| FR-14 | Nhắc ôn hằng ngày | Thông báo theo giờ tự chọn, kèm số thẻ đến hạn. Android: thông báo trong app. Web: Web Push, giờ bước 15 phút, cấu hình riêng từng thiết bị, tối đa một lần mỗi ngày, không còn thẻ thì không gửi | P0 |
| FR-15 | Nhập và xuất | CSV hai chiều; file TSV nhập được vào Anki | P0 |
| FR-16 | Xoá tài khoản | Xoá toàn bộ dữ liệu của người dùng trên server | P0 |
| FR-17 | Chuyển nhà cung cấp AI | Hết hạn mức thì thử nhà cung cấp tiếp theo; làm khi cần | P1 |
| FR-18 | Giới hạn thẻ mới | Tối đa 20 thẻ mới mỗi ngày (mặc định, đổi được theo FR-25); thẻ đến hạn ôn lại không bị giới hạn | P0 |
| FR-19 | Chuỗi ngày học | Màn Hôm nay hiển thị chuỗi; một ngày được tính khi ôn ít nhất một thẻ | P0 |
| FR-20 | Gõ chữ (game) | Từ lấy từ thẻ rơi xuống, gõ hết từ để bắn; hai kiểu: từ hiện sẵn, hoặc nghĩa tiếng Việt rơi và gõ từ tiếng Anh; sidebar hiện nghĩa, phiên âm, ví dụ của từ vừa gõ; hết mạng (3) thì liệt kê từ bị rơi để luyện lại; có tạm dừng; tốc độ rơi chọn Dễ, Trung bình, Khó và tăng dần theo thời gian; có cảnh 2D (tàu, khiên, vật thể, đạn, nổ), âm thanh tắt được, kỷ lục lưu trên máy theo kiểu chơi và tốc độ; không đổi lịch ôn | P2 |
| FR-21 | Web cài được và mở khi mất mạng (PWA) | Cài được lên màn hình chính; mở lại và ôn khi tắt mạng, có mạng thì đồng bộ (khi mở trang, khi quay lại tab hoặc bấm đồng bộ). Service worker chỉ lưu phần vỏ của app, không lưu phản hồi API | P1 |
| FR-22 | Ôn theo bộ hoặc tag | Chỉ lấy thẻ của bộ hoặc tag đã chọn; vẫn chung giới hạn 20 thẻ mới mỗi ngày; không có thẻ đến hạn thì luyện cả phần đó, không đổi lịch | P1 |
| FR-23 | Hoàn tác lần chấm | Trong phiên lật thẻ, lấy lại được lần chấm gần nhất: lịch trở về như cũ, chấm lại được. Lịch sử đã đồng bộ lên server thì server vẫn giữ (review_logs chỉ thêm) | P1 |
| FR-24 | Thống kê | Màn Hôm nay có: tỉ lệ nhớ 30 ngày (không tính lần học đầu của thẻ), lịch ôn 12 tuần, số thẻ đến hạn 7 ngày tới (hôm nay gồm cả quá hạn), 5 từ quên nhiều nhất. Tính trên máy, chạy được khi mất mạng | P2 |
| FR-25 | Chọn số thẻ mới mỗi ngày | 0 đến 100, mặc định 20, lưu theo tài khoản; đổi ở Cài đặt khi có mạng; máy khác nhận khi đồng bộ; số ở menu extension đổi theo | P1 |
| FR-26 | Bộ từ thông dụng | Khoảng 750 từ kèm nghĩa, phiên âm, ví dụ, tag "thông dụng", đi kèm web; thêm vào bộ "Từ thông dụng" bằng một nút ở màn Nhập và xuất; từ đã có thì bỏ qua; dùng được khi mất mạng. Từ người dùng tự lưu được học trước từ của bộ này | P1 |
| FR-27 | Chia sẻ bộ thẻ | Tạo link cho một bộ (tối đa 1.000 thẻ, 20 link mỗi người); người được mời mở link, xem trước, chép vào bộ cùng tên. Chỉ gồm từ, nghĩa, phiên âm, ví dụ; không gồm câu gốc, link trang, tag, lịch ôn. Bản chép độc lập. Chia sẻ lại giữ link và cập nhật nội dung; chủ thu hồi được; xoá tài khoản thì link mất | P1 |
| FR-28 | Quản trị thành viên | Hai quyền: admin (email trong secret `ADMIN_EMAILS`) và người dùng thường. Admin mời email, khoá, mở khoá và đặt lượt AI mỗi ngày (0–500) trên web; xem lượt AI đã dùng và còn lại trong ngày (UTC) của từng người và ước tính của cả nhóm (khoảng 2.900 lượt, từ 10.000 neuron). Khoá chặn ngay, kể cả email trong `ALLOWED_EMAILS`, dữ liệu được giữ; không khoá được admin | P1 |
| FR-29 | Tô từ đã lưu khi đọc | Extension gạch chân từ đã lưu (và dạng chia theo quy tắc) trên trang đang đọc, không sửa HTML của trang; rê chuột thấy nghĩa, nghe, mở thẻ. Bỏ thẻ của bộ từ thông dụng và thẻ có `stability` từ 90 ngày; tối đa 3.000 từ, 500 chỗ mỗi trang. So khớp trên máy. Tắt được trong cài đặt và theo từng trang | P1 |
| FR-30 | Lật thẻ chiều Việt sang Anh | Trong phiên lật thẻ, nút "Việt → Anh" đổi mặt hỏi thành nghĩa và câu đã che từ; không hiện hay đọc từ tiếng Anh trước khi lật. Chung một lịch ôn; nhớ lựa chọn trên thiết bị; thẻ chưa có nghĩa giữ chiều cũ | P1 |
| FR-31 | Mức nhớ mục tiêu | Chọn 85%, 90% (mặc định) hoặc 95% trong Cài đặt, riêng từng thiết bị; mức cao thì khoảng cách ôn ngắn hơn, áp dụng từ lần chấm tiếp theo | P1 |
| FR-32 | Đánh dấu đã thuộc | Từ hộp nghĩa trên trang (có Hoàn tác) hoặc chi tiết thẻ ("Học lại" để bỏ). Gắn tag `đã thuộc`; thẻ có tag này không được tô, không vào lịch ôn, thẻ mới, số đến hạn hay nhắc ôn; lịch cũ được giữ nguyên | P1 |
| FR-33 | Trang Giới thiệu | Trang tĩnh tại `/about/`, xem không cần đăng nhập: mở đầu diễn lại cảnh tra và lưu từ, thẻ, lịch ôn, bốn cách ôn, game Gõ chữ chơi thử được (từ mẫu, không lưu kỷ lục), dữ liệu gửi đi, nút tải extension. Không nằm trong bản lưu offline của PWA | P1 |
| FR-34 | Trang Hướng dẫn | `#/guide`, xem không cần đăng nhập, có trong bản lưu offline. Tám mục, mỗi mục có link riêng `#/guide/<mục>`: cài extension, lưu từ, đọc bài, ôn, quản lý thẻ, chỉnh nhịp học, điện thoại, trục trặc. Đổi tính năng thì sửa nội dung cùng lúc | P1 |
| FR-35 | Đọc bài báo theo chủ đề | GitHub Actions lấy bài 3 lần mỗi ngày (khoảng 06:17, 12:17, 18:17 giờ Việt Nam) từ 21 feed (8 feed của BBC, gồm BBC Sport thay ESPN vì ESPN chặn máy của GitHub), tối đa 10 bài mỗi feed mỗi lần; chín chủ đề: Chính trị, Tài chính, Công nghệ và khoa học, Môi trường, Sức khoẻ, Giáo dục, Văn hoá, Game, Thể thao. Web liệt kê theo chủ đề, ghi nguồn, tác giả, link gốc, giấy phép; bài BBC chỉ có tiêu đề, tóm tắt nên không nằm trong "Tất cả", chỉ trong chủ đề của chúng. Mỗi bài có tối đa một ảnh bìa, trỏ thẳng tới máy chủ của nguồn (chỉ https, không lưu bản sao). Bài cũ hơn `ARTICLE_DAYS` (mặc định 14) bị xoá. Chỉ đọc khi có mạng | P1 |
| FR-36 | Tra từ khi đọc bài | Bôi đen tối đa 64 ký tự: nghĩa từ điển, bấm "Hỏi AI" mới gọi AI, lưu thẻ kèm câu, bản dịch câu và link bài. Câu tới 600 ký tự: bấm "Dịch câu", tính một lượt AI. Từ đã lưu được gạch chân, đọc to được từng đoạn. Extension không chạy trong phần chữ của bài | P1 |

- **Chấm điểm ngoài lật thẻ:** gõ lại, trắc nghiệm, nghe tự chấm thẻ đến hạn (đúng = Được, sai = Quên); thẻ chưa đến hạn không đổi lịch.
- **Đăng ký:** chỉ email trong danh sách cấu hình trên Worker (đã được Google xác minh) mới tạo được tài khoản; danh sách trống nghĩa là đóng đăng ký.
- **Bộ mặc định:** server tạo bộ "Chung" khi tạo tài khoản, mọi thẻ luôn thuộc một bộ; bộ này đổi tên được nhưng không xoá được.
- **Thêm thẻ tay:** gợi ý nghĩa và phiên âm từ từ điển, không dùng lượt AI.
- **Hướng giao diện:** lấy ý tưởng bố cục từ Quizlet, nhận diện làm riêng.

### Hiển thị popup

Người dùng chọn một trong hai kiểu trong cài đặt extension; mặc định đề xuất là bấm icon.

| Kiểu | Cách hoạt động |
| --- | --- |
| Bấm icon (mặc định) | Bôi đen thì hiện icon cạnh vùng chọn, giống Google Dịch; bấm icon mới tra và mở popup |
| Tự động | Giữ vùng chọn đủ N ms thì tra và mở popup; N chỉnh được từ 200 đến 2.000 ms, mặc định 500 ms |

- Đổi vùng chọn trước khi hết N ms thì huỷ lần tra đó.
- Kiểu tự động chỉ áp dụng khi chọn tối đa 5 từ; dài hơn thì hiện icon.
- Không kích hoạt trong ô nhập liệu, ô mật khẩu và trang người dùng đã tắt.
- Bấm ra ngoài hoặc nhấn Esc để đóng popup.

### Yêu cầu phi chức năng

- Popup mở trong 300 ms sau khi kích hoạt (bấm icon hoặc hết N ms); nghĩa từ điển dưới 1 giây; AI tối đa 15 giây.
- Mỗi người chỉ đọc và ghi được dữ liệu của mình.
- Khoá bí mật chỉ nằm trên Workers, không nằm trong extension hay app.
- Extension chỉ gửi từ và câu chứa từ khi tra; ở kiểu tự động, việc gửi diễn ra mà không cần bấm.
- Không dịch vụ nào yêu cầu thẻ thanh toán.

## Thiết kế

Cả ba client gọi chung một API trên Workers; app Android giữ bản dữ liệu cục bộ để ôn offline.

&#91;embedded content: kiến trúc hệ thống\]

### Màn hình

| Nơi | Màn hình |
| --- | --- |
| Extension | Icon khi bôi đen, popup nghĩa và lưu, đăng nhập, cài đặt (kiểu hiện popup, thời gian chờ N, bộ mặc định, tắt theo trang) |
| Web và app | Hôm nay (số thẻ đến hạn), phiên ôn, danh sách thẻ, chi tiết thẻ, bộ và tag, nhập/xuất, cài đặt |

### Dữ liệu (D1)

| Bảng | Cột chính |
| --- | --- |
| `users` | id, google\_sub, email, created\_at |
| `decks` | id, user\_id, name, updated\_at, deleted\_at, seq |
| `cards` | id, user\_id, deck\_id, word, lemma, meaning\_vi (mảng JSON, nghĩa đầu là nghĩa chính), ipa, example, source\_sentence, source\_url, tags, meaning\_source, updated\_at, deleted\_at, seq |
| `review_states` | card\_id, user\_id (server chép từ chủ thẻ), state, due\_at, last\_review\_at, stability, difficulty, reps, lapses, updated\_at, seq |
| `review_logs` | id, card\_id, user\_id (server chép từ chủ thẻ), rating, mode (`flip`, `type`, `choice`, `listen`), reviewed\_at, seq |
| `dictionary` | word, pos, ipa, meanings\_json, examples\_json |
| `ai_cache` | key (từ + hash câu), result\_json, created\_at |
| `ai_usage` | user\_id, day, count |
| `articles` | id, url (duy nhất), source, topic, title, author, summary, content\_html, words, published\_at, fetched\_at, image\_url |
| `shared_decks` | id, user\_id, deck\_id, name, count, cards\_json, created\_at |

`id` là UUID tạo ở client để lưu được khi offline. Xoá là xoá mềm qua `deleted_at` để đồng bộ. `seq` là số tăng dần do server gán mỗi lần ghi, dùng làm mốc đồng bộ.

### API

| Endpoint | Việc |
| --- | --- |
| `POST /auth/google` | Đổi ID token của Google lấy phiên đăng nhập |
| `POST /lookup` | Nhận từ và câu (câu không bắt buộc); trả ngay từ gốc, nghĩa từ điển, kết quả `ai_cache` nếu có và `duplicate` (thẻ mới nhất của người dùng cùng từ gốc hoặc cùng từ, chưa xoá, đủ cột để push lại; không có thì `null`) |
| `POST /shares`, `GET /shares`, `GET /shares/:id`, `DELETE /shares/:id` | Tạo hoặc cập nhật bản chụp một bộ (`deckId`); liệt kê link của mình; đọc một link (người được mời nào cũng được); thu hồi (chỉ chủ) |
| `GET /words` | Từ để extension tô: `id`, `word`, `lemma`, nghĩa đầu tiên; thẻ chưa xoá, không thuộc bộ có sẵn, chưa nhớ chắc, mới sửa trước, tối đa 3.000 |
| `POST /words/:id/known` | `{known}`: thêm hoặc bỏ tag `đã thuộc` của thẻ mình; `updated_at` và `seq` tăng để các máy nhận |
| `GET /decks` | Các bộ chưa xoá của người dùng (`id`, `name`, `is_default`) |
| `POST /me/settings` | Đổi `newPerDay` (số nguyên 0–100); `GET /sync/pull` trả lại giá trị này cùng `userId` |
| `POST /lookup/ai` | Nhận từ và câu; AI chọn nghĩa, tính vào hạn mức ngày của người dùng |
| `GET /me/summary?tz=` | Số thẻ đến hạn hôm nay (cách đếm như màn Hôm nay: thẻ ôn hạn trước nửa đêm theo `tz`, cộng thẻ mới còn lại trong hạn mức ngày của người dùng), lượt AI còn lại và hạn mức ngày (`aiLimit`), 5 thẻ lưu gần nhất. `tz` là `getTimezoneOffset()` của máy, thiếu thì tính theo UTC |
| `POST /sync/push` | Gửi thay đổi theo lô nhỏ |
| `GET /sync/pull?since=` | Lấy thay đổi có `seq` lớn hơn mốc đồng bộ trước |
| `DELETE /me` | Xoá tài khoản và dữ liệu |
| `POST /ingest/articles` | Chỉ cho script lấy bài, khoá `INGEST_KEY` (thiếu khoá trên Worker thì 404). Tối đa 10 bài; bỏ link sai tên miền của nguồn; xoá bài quá hạn |
| `GET /articles?topic=&before=&beforeId=`, `GET /articles/:id` | Danh sách (30 bài, không kèm nội dung) và một bài; 404 khi đã xoá |
| `POST /translate` | `{sentence}` 1–600 ký tự; AI dịch, tính một lượt, lưu vào `ai_cache` |
| `GET /me/reminder/key`, `POST /me/reminder`, `DELETE /me/reminder` | Khoá công khai VAPID; lưu `{endpoint, minute, tz}` của thiết bị (tối đa 10, chỉ dịch vụ đẩy của trình duyệt); huỷ theo `endpoint`. Cron mỗi 15 phút gửi |
| `GET /admin/members`, `POST /admin/members` | Chỉ admin (người khác nhận 403): liệt kê thành viên; thêm hoặc sửa theo `email` (`aiLimit`, `blocked`) |

## Kỹ thuật

Web viết bằng React và TypeScript, app Android viết bằng Flutter, extension viết riêng bằng TypeScript. Ba client dùng chung một API và cùng giao thức đồng bộ.

| Phần | Lựa chọn đề xuất |
| --- | --- |
| Extension | TypeScript, Manifest V3, popup trong Shadow DOM để không vỡ CSS trang |
| Web | React, TypeScript, Vite; kho cục bộ IndexedDB (Dexie); thư viện `ts-fsrs`; host dạng file tĩnh trên Cloudflare |
| App Android | Flutter, `drift` (SQLite); FSRS bằng gói Dart (làm ở giai đoạn 3) |
| API | Workers với TypeScript và Hono |
| Đăng nhập | Google Sign-In; Worker xác minh ID token. Không tự lưu mật khẩu vì gói free giới hạn CPU rất thấp |
| Lịch ôn | Thuật toán FSRS, tính ở client. Không dùng bước học trong ngày: khoảng ôn nhỏ nhất là 1 ngày. Thẻ "đến hạn hôm nay" là thẻ có hạn trước nửa đêm tối nay theo giờ máy |
| Phát âm | Web Speech API trên trình duyệt, `flutter_tts` trên Android |
| Nhắc ôn | Android: `flutter_local_notifications`, không cần server. Web: Web Push không nội dung, ký VAPID, gửi bằng cron của Workers; service worker tự đếm thẻ từ IndexedDB |
| Từ điển | [english-vietnamese-dictionary](https://github.com/skypediacode/english-vietnamese-dictionary) (SQLite, CC BY-SA 4.0), phải ghi nguồn kèm nội dung ATTRIBUTION.md |

### Thứ tự tra từ

1. Chuẩn hoá từ về dạng gốc (went → go).
2. Tra bảng `dictionary` để có phiên âm và các nghĩa.
3. Tìm trong `ai_cache`; có thì trả luôn.
4. Nếu người dùng còn lượt trong ngày (`users.ai_limit`, mặc định 50), gọi AI theo thứ tự nhà cung cấp với từ, câu và các nghĩa từ điển. AI trả JSON: nghĩa phù hợp, giải thích ngắn, ví dụ.
5. Nếu mọi nhà cung cấp lỗi, hết hạn mức hoặc quá 15 giây, trả kết quả từ điển.
6. Nếu từ điển cũng không có, mở ô tự gõ.

Bước 1–3 thuộc `POST /lookup`; bước 4–5 thuộc `POST /lookup/ai`.

Cụm từ và câu dài chỉ có AI xử lý được; khi hết hạn mức, người dùng tự gõ.

### Cách dùng từ điển và AI

Từ điển cung cấp các nghĩa, AI chỉ chọn nghĩa đúng với câu đang đọc. Ví dụ với câu "We sat on the bank of the river":

1. Truy vấn D1: `SELECT ipa, pos, meanings_json FROM dictionary WHERE word = ?` trả về "ngân hàng", "bờ (sông, hồ)", "dãy, hàng".
2. Worker gửi cho AI từ, câu và danh sách nghĩa.
3. AI trả `{"index": 1, "meaning_vi": "bờ sông", "note": "..."}`; `index = -1` nghĩa là không nghĩa nào khớp và AI tự dịch. AI cũng trả `sentence_vi` và `example_vi`: bản dịch câu đang đọc và câu ví dụ, hiển thị trong popup. `sentence_vi` được lưu vào thẻ (cột `cards.sentence_vi`) nếu AI đã trả về trước khi bấm Lưu; `example_vi` không lưu. Đo 20 câu: khoảng 5,8 neuron mỗi lượt, trung vị 3,7 giây, 2 lượt quá 5 giây, nên ngày 10/12/2026 nâng giới hạn lên 15 giây.
4. Popup đưa nghĩa được chọn lên đầu, gắn nhãn AI, vẫn hiện các nghĩa khác.

Prompt phải nêu rõ câu trích chỉ là dữ liệu, không phải chỉ dẫn. JSON sai định dạng thì bỏ qua và hiện nghĩa từ điển.

**Nguồn từ điển (đã chốt):** [english-vietnamese-dictionary](https://github.com/skypediacode/english-vietnamese-dictionary), khoảng 106.000 từ. Không dùng kaikki. Dạng biến thể (went, children) là mục riêng ghi "quá khứ của go", "Số nhiều của child". Nạp hơn 100.000 dòng phải chia nhiều ngày vì hạn mức ghi của D1.

### Chuyển nhà cung cấp AI khi hết hạn mức

FR-17: hết hạn mức của một nhà cung cấp thì hệ thống tự thử nhà cung cấp tiếp theo, cuối cùng là từ điển; chấp nhận chất lượng chênh lệch. Đổi model trong Cloudflare không thêm lượt vì 10.000 neuron là quỹ chung.

| Thứ tự | Nhà cung cấp | Hạn mức miễn phí | Lượt tra/ngày (ước tính) | Trạng thái đề xuất |
| --- | --- | --- | --- | --- |
| 1 | Cloudflare Workers AI | [10.000 neuron/ngày](https://developers.cloudflare.com/workers-ai/platform/pricing/) | khoảng 2.900 (đã đo) | Bật từ bản đầu |
| 2 | Groq `gpt-oss-20b` | [1.000 request, 200.000 token/ngày](https://console.groq.com/docs/rate-limits) | khoảng 400 | Thêm khi cần |
| 3 | Gemini Flash-Lite | [khoảng 500 request/ngày](https://www.scriptbyai.com/gemini-api-free-tier-limits/) | khoảng 500 | Tắt mặc định |
| 4 | Từ điển | Không dùng AI | Theo hạn mức Cloudflare | Luôn bật |

Ước tính giả định 500 token mỗi lượt. Hạn mức của Groq và Gemini cần xem lại trong tài khoản thật. Gemini tắt mặc định vì ở gói free, [nội dung gửi lên được dùng để cải thiện sản phẩm](https://aistudio.google.com/docs/pricing).

- Gặp lỗi 429 thì đánh dấu nhà cung cấp đã hết đến giờ reset và bỏ qua.
- Cả chuỗi dùng chung giới hạn 15 giây.
- API key để trong secret của Workers.
- Dưới 10 người dùng cần tối đa khoảng 500 lượt/ngày, nên riêng Workers AI đã đủ.

### Đồng bộ offline

Client ghi vào SQLite trước, xếp thay đổi vào hàng đợi, rồi đẩy lên theo lô tối đa 20 mục. Xung đột thẻ: bản có `updated_at` mới hơn thắng. Mốc pull dùng `seq` của server, không dùng giờ máy client. Client phải gửi nguyên cả dòng mỗi lần push; trường bỏ trống bị ghi đè bằng giá trị rỗng. Client phải gửi nguyên cả dòng mỗi lần push; trường bỏ trống bị ghi đè bằng giá trị rỗng. `review_logs` chỉ thêm, không sửa.

### Bảo mật

- Mọi truy vấn lọc theo `user_id` lấy từ phiên đăng nhập.
- Câu gốc là dữ liệu không tin cậy: giới hạn độ dài, tách khỏi chỉ dẫn trong prompt, chỉ hiển thị dạng văn bản.
- Giới hạn tần suất theo người dùng; đăng ký giới hạn theo người được mời: `ADMIN_EMAILS`, rồi bảng `members` (dòng bị khoá thì chặn), rồi `ALLOWED_EMAILS`.
- Giới hạn 300 request mỗi phút theo người dùng (đăng nhập: theo IP), đếm riêng ở từng điểm Cloudflare; vượt thì trả 429.
- Email bị khoá hoặc bị bỏ khỏi danh sách thì phiên cũ mất hiệu lực ngay; riêng `DELETE /me` vẫn gọi được để xoá dữ liệu.
- Extension chỉ nhận ID token có `nonce` đúng với lần đăng nhập đó.
- Web nhớ `user.id` của dữ liệu trên máy; đăng nhập lại mà id khác (tài khoản đã xoá rồi tạo lại) thì bỏ dữ liệu cũ.
- `DELETE /me` xoá người dùng, bộ, thẻ, lịch và lịch sử ôn, số lượt AI, link chia sẻ, cấu hình nhắc ôn, dòng `members` của người đó (dòng bị khoá thì giữ để không tự mở khoá được). `ai_cache` dùng chung, khoá là hàm băm, không gắn với ai nên được giữ.
- Link trang bỏ tên đăng nhập, mật khẩu và các tham số giống token, khoá, mã phiên trước khi lưu.
- File CSV xuất ra phải vô hiệu hoá ô bắt đầu bằng `=`, `+`, `-`, `@`.

## Kế hoạch

Làm theo thứ tự để sau giai đoạn 2 đã tự dùng được; thời lượng tính cho một người làm ngoài giờ và chỉ là ước lượng.

| Giai đoạn | Nội dung | Xong khi | Ước lượng |
| --- | --- | --- | --- |
| 0. Thử nghiệm | So 2–3 model AI trên 50 câu thật; đo độ phủ từ điển và nạp thử vào D1 | Chọn được model, đo được neuron mỗi lượt, biết độ phủ từ điển | 3–4 ngày |
| 1. Lõi | API (gồm sync push/pull), đăng nhập, tra từ, extension lưu thẻ | Lưu được thẻ từ một trang bất kỳ | 2 tuần |
| 2. Ôn tập (web) | Web React với IndexedDB và đồng bộ: danh sách thẻ, lật thẻ, FSRS, phát âm | Ôn hằng ngày được trên web | 2 tuần |
| 3. Android | App Android, offline, nhắc ôn | Ôn khi tắt mạng rồi đồng bộ đúng | 2 tuần |
| 4. Bổ sung | Gõ lại từ, trắc nghiệm, nhập/xuất | Đạt FR-10, FR-11, FR-15 | 1–2 tuần |
| 5. Mời người dùng | Giới hạn lượt, quyền riêng tư, xoá tài khoản, phát hành | Một người khác cài và dùng được | 1 tuần |

### Đã chốt thêm

- Ngày 15/12/2026: Gõ lại từ và trắc nghiệm trên web (thuộc giai đoạn 4) được làm sớm, cùng kiểu Nghe.
- Ngày 17/12/2026: Nhập và xuất trên web (FR-15, giai đoạn 4) được làm sớm.
- Ngày 23/12/2026: làm PWA cho web (FR-21) trước app Android.
- Ngày 24/12/2026: đọc bài báo (FR-35, FR-36) được làm sớm. Lấy bài bằng GitHub Actions thay vì cron của Workers. Dùng The Conversation dù việc lấy tự động có thể bị coi là đăng lại có hệ thống, và PC Gamer dù không thấy giấy phép cho đăng lại: app nội bộ, không thu phí, chủ dự án nhận rủi ro.
- Ngày 23/12/2026: chỉ bắt đầu làm mobile (giai đoạn 3: FR-13, FR-14) khi web và extension đã chạy ổn định; chủ dự án quyết thời điểm.

- Tối đa dưới 10 người đăng ký, dùng nội bộ trước. Với 50 lượt mỗi người, tổng chưa tới 500 lượt AI/ngày, thấp hơn mức đo được khoảng 2.900.
- Chỉ hỗ trợ Chrome và Edge.
- Manifest của extension có trường `key` để ID cố định khi load unpacked, cần cho đăng nhập Google.
- Dùng địa chỉ miễn phí của Cloudflare, không mua tên miền.
