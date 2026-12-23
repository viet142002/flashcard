# FR-14 trên web: nhắc ôn hằng ngày

Ngày 23/12/2026. Trạng thái: đã duyệt 23/12/2026, đã làm. Khoá công khai cũng đặt bằng secret để một script tạo cả cặp.

## Mục đích

Đến giờ người dùng chọn, web gửi thông báo đẩy để họ mở ôn, kể cả khi web đang đóng. FR-14 vốn ghi cho Android; làm thêm trên web, trước giai đoạn 3.

## Cách đã cân nhắc

| Cách | Được | Mất |
| --- | --- | --- |
| **A. Web Push, Worker chạy theo lịch (chọn)** | Tới cả khi web đóng; miễn phí; không thêm thư viện | Thêm bảng, lịch chạy và một cặp khoá |
| B. Trình duyệt tự hẹn giờ | Không cần server | Web đóng thì không nhắc được |
| C. Tải file lịch (.ics) để điện thoại nhắc | Gần như không có code | Không bỏ qua được ngày đã ôn hết; đổi giờ phải tải lại |

## Người dùng thấy gì

Cài đặt có nhóm "Nhắc ôn":

- Công tắc "Nhắc hằng ngày". Bật thì trình duyệt hỏi quyền thông báo.
- Ô chọn giờ, bước 15 phút, mặc định 20:00.
- Cấu hình riêng từng thiết bị.
- Trình duyệt không hỗ trợ hoặc đã chặn quyền thì nói rõ cách xử lý. iPhone (iOS 16.4 trở lên) phải thêm web vào màn hình chính trước.

Thông báo: "Đến giờ ôn từ", kèm "N thẻ đến hạn" đếm từ dữ liệu trên thiết bị đó (có thể lệch nếu vừa ôn ở máy khác và chưa đồng bộ). Bấm vào thì mở web.

Không còn thẻ nào đến hạn thì không gửi. Mỗi thiết bị tối đa một lần mỗi ngày.

## Kỹ thuật

- Migration `0008`, chỉ thêm bảng `reminders(endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, minute INTEGER NOT NULL, tz INTEGER NOT NULL, last_day TEXT)`.
- API: `POST /me/reminder` `{endpoint, minute, tz}`, `DELETE /me/reminder` `{endpoint}`. `user_id` lấy từ phiên. Chỉ nhận endpoint `https` của dịch vụ đẩy đã biết (Google, Mozilla, Apple, Microsoft), để Worker không bị dùng gọi địa chỉ tuỳ ý.
- Cron mỗi 15 phút: chọn thiết bị đến giờ, bỏ người bị khoá và người không có thẻ đến hạn, gửi thông báo rỗng ký bằng VAPID (WebCrypto). Dịch vụ đẩy trả 404 hoặc 410 thì xoá dòng.
- Service worker nhận thông báo, đếm thẻ trong IndexedDB rồi hiện.
- Đăng xuất hoặc `DELETE /me` thì xoá dòng.
- Secret mới `VAPID_PRIVATE_KEY` (chủ dự án tự đặt), biến công khai `VAPID_PUBLIC_KEY`.

## Kiểm tra

Test chọn đúng giờ theo múi giờ, không gửi hai lần một ngày, bỏ qua khi không có thẻ, phân quyền, kiểm endpoint, chữ ký VAPID, xoá dòng khi 410.

Phải thử tay trên điện thoại thật: thông báo đẩy không kiểm được bằng test.

## Triển khai (hỏi trước từng bước)

Tạo cặp khoá, đặt secret, migration `0008`, deploy API (kèm cron), deploy web.

Sau khi làm: cập nhật `docs/frd.md`, `docs/screens.md`, `AGENTS.md` (ngoại lệ làm sớm) và trang Quyền riêng tư (lưu địa chỉ nhận thông báo).
