# FR-28: Quản trị thành viên

Ngày 23/12/2026. Trạng thái: đã duyệt 23/12/2026, đã làm.

## Mục đích

Admin mời, khoá người dùng và chỉnh hạn mức AI ngay trên web, không phải gõ `wrangler secret put` (lệnh này ghi đè cả danh sách và không đọc lại được).

Chỉ có hai quyền: admin và người dùng thường. Không làm: bật tắt từng khả năng, nhiều mức quyền, gửi email mời, admin xem hay xoá dữ liệu của người khác.

## Cách đã cân nhắc

| Cách | Được | Mất |
| --- | --- | --- |
| **A. Admin trong secret, thành viên trong bảng D1 (chọn)** | Không ai tự nâng quyền; không tự khoá mình; không sửa D1 bằng tay | Đổi admin phải dùng `wrangler` |
| B. Cột `role` trong `users` | Đổi admin được trên web | Admin đầu tiên phải sửa D1 bằng tay; lỗi phân quyền thì nâng quyền được |
| C. Giữ secret, viết script thêm email | Không đổi code app | Không có màn quản lý, vẫn cần máy có `wrangler` |

## Dữ liệu

Migration `0007`, chỉ thêm bảng:

`members(email TEXT PRIMARY KEY, ai_limit INTEGER NOT NULL DEFAULT 50, blocked INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)`; email lưu chữ thường.

Secret mới `ADMIN_EMAILS`, cùng định dạng với `ALLOWED_EMAILS`.

## Luật cho vào

Kiểm ở đăng nhập và mọi request, theo thứ tự:

1. Email trong `ADMIN_EMAILS`: cho vào.
2. Có dòng `members` bị khoá: chặn, kể cả khi email nằm trong `ALLOWED_EMAILS`.
3. Có dòng `members` không khoá, hoặc email trong `ALLOWED_EMAILS`: cho vào.
4. Còn lại: chặn.

Người đang dùng không bị ảnh hưởng.

## API

Chỉ admin; người khác nhận 403. Admin xác định bằng email của `user_id` trong phiên.

- `GET /admin/members`: gộp `members`, tài khoản đã đăng ký và `ALLOWED_EMAILS`; mỗi mục có email, đã đăng nhập chưa, hạn mức AI, bị khoá, là admin.
- `POST /admin/members` `{email, aiLimit?, blocked?}`: thêm hoặc sửa. Hạn mức 0–500, ghi cả vào `users.ai_limit` nếu tài khoản đã có. Tài khoản tạo sau lấy hạn mức từ `members`. Không khoá được admin.

`DELETE /me` xoá thêm dòng `members` của người đó, trừ dòng bị khoá (nếu xoá thì người bị khoá tự mở khoá được).

## Web

Màn Cài đặt có thêm dòng "Quản trị", chỉ hiện khi `GET /admin/members` không trả 403. Màn quản trị: ô nhập email và nút "Mời"; danh sách thành viên, mỗi dòng có hạn mức AI (sửa được) và nút "Khoá" hoặc "Mở khoá". Khoá thì hỏi lại. Đủ 4 trạng thái tải, trống, lỗi, bình thường. Cần mạng.

Extension không đổi.

## Kiểm tra

Test phân quyền `/admin/*`, thứ tự luật cho vào, hạn mức AI sau khi sửa, và `DELETE /me`.

## Triển khai (hỏi trước từng bước)

Migration `0007` lên D1 thật, đặt `ADMIN_EMAILS`, deploy API, rồi deploy web.

Sau khi làm: thêm FR-28 vào `docs/frd.md`, màn mới vào `docs/screens.md`, sửa `api/DEPLOY.md`.
