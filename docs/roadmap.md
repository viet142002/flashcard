# Lịch thực hiện đề xuất

Lập ngày 23/12/2026. Trạng thái: **đợt 1 đến 5 đã làm trên nhánh `uat`; đợt 0 (đưa lên bản thật, chốt giai đoạn 2) chưa làm**. Các mốc tính cho một người làm ngoài giờ và chỉ là ước lượng.

Tài liệu này không thay đổi yêu cầu. Mục nào được duyệt thì mới thêm mã FR vào [frd.md](frd.md) và màn hình vào [screens.md](screens.md), rồi mới code. Mã FR-21 trở đi dưới đây là mã dự kiến.

## Lịch

| Đợt | Thời gian | Việc | Xong khi |
| --- | --- | --- | --- |
| 0. Chốt giai đoạn 2 | 23/12 – 27/12 | Đưa bản sửa 6 lỗi lên: merge, chạy migration 0004, deploy API và web, phát hành extension. Nạp từ điển file 002, 003. Thử tay các mục giai đoạn 1 còn nợ (ba loại trang, Hoàn tác, kiểu Tự động, lưu khi mất mạng, Edge) | Ôn hằng ngày được trên web; ghi nhật ký qua cổng ở AGENTS.md mục 9 |
| 1. Chất lượng dữ liệu | 28/12 – 03/01 | Cảnh báo trùng (FR-07) ở popup, hộp "Thêm thẻ"; `GET /decks`; lỗi nhỏ còn nợ (429 hiện "Lỗi máy chủ", hoàn tác lỗi không báo, giới hạn độ dài ô nhập, tên bảng `constructor` trả 500, `/lookup` chưa kiểm người dùng còn tồn tại, bỏ token khỏi query URL) | Lưu lại từ đã có thì được hỏi thêm nghĩa hay tạo mới |
| 2. PWA | 04/01 – 10/01 | FR-21: manifest, icon, service worker cho phần vỏ; favicon và icon extension | Cài được lên màn hình chính, mở và ôn khi tắt mạng rồi đồng bộ đúng |
| 3. Trải nghiệm ôn | 11/01 – 24/01 | FR-22 ôn theo bộ hoặc tag; FR-23 hoàn tác lần chấm; phiên ôn trên điện thoại (ẩn thanh điều hướng, nút chấm sát đáy); tô đậm từ trong câu ở mặt trước | Đang dùng hằng ngày không phải thoát phiên để sửa lỗi bấm |
| 4. Thống kê và danh sách | 25/01 – 05/02 | FR-24 thống kê (tỉ lệ nhớ, lịch nhiệt, dự báo 7 ngày, từ hay quên); FR-25 tự chọn số thẻ mới mỗi ngày (web và `GET /me/summary` cùng đổi); danh sách thẻ: nút nghe, sắp xếp, chọn tất cả, gom bộ lọc trên điện thoại | Màn Hôm nay cho thấy tiến bộ |
| Nghỉ Tết | 06/02 – 14/02 | | |
| 5. Mời người dùng | 15/02 – 28/02 | `DELETE /me` (FR-16); kiểm `nonce`; giới hạn tần suất; thu hồi phiên khi gỡ email; cập nhật trang quyền riêng tư; link tải extension ở màn trống; báo có bản extension mới | Một người khác cài và dùng được |

## Chưa xếp lịch

- **Mobile (app Android, giai đoạn 3):** chỉ bắt đầu khi web và extension đã ổn định (quyết định ngày 23/12/2026). Lúc đó mới chọn cách nhắc ôn: Web Push hay Flutter.
- Extension tô từ đã lưu khi gặp lại trên trang.
- Extension: phím tắt, menu chuột phải, iframe.
- Lật thẻ chiều Việt sang Anh.
- AI tạo thêm ví dụ, mẹo nhớ, họ từ (dùng chung hạn mức neuron).

## Ràng buộc

- Không sang giai đoạn sau khi chưa qua cổng (AGENTS.md mục 5). PWA đứng trước Android là thay đổi thứ tự, cần chủ dự án duyệt.
- Deploy, migration trên D1 thật, xoá DB nháp `flashcard-spike`: hỏi trước.
- Nhánh `uat` hiện chỉ là nhánh code. Cloudflare mới có một môi trường, nên deploy từ `uat` là đè lên bản thật. Muốn thử tách biệt thì phải tạo thêm Worker và D1 cho uat (còn trong gói free) trước đợt 0.
