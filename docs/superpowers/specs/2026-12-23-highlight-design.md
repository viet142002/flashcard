# FR-29: Tô từ đã lưu trên trang đang đọc

Ngày 23/12/2026. Trạng thái: đã duyệt 23/12/2026, đã làm.

## Mục đích

Khi đọc trang tiếng Anh, người dùng gặp lại từ mình đang học ngay trong ngữ cảnh mới, không phải mở app.

Không làm: đổi lịch ôn khi gặp lại từ, tô từ chưa lưu, dịch cả trang, chạy trong iframe hay PDF.

## Cách đã cân nhắc

| Cách | Được | Mất |
| --- | --- | --- |
| **A. CSS Custom Highlight API (chọn)** | Tô mà không sửa HTML của trang, nên không vỡ giao diện hay làm hỏng React; nhanh | Không tự có sự kiện rê chuột, phải tính từ vị trí con trỏ; tooltip cần Chrome, Edge 128 trở lên |
| B. Bọc từ trong thẻ `<mark>` | Dễ bắt sự kiện | Sửa DOM của trang: vỡ bố cục, lỗi ở trang dùng React, hỏng khi chép nội dung |
| C. Chỉ tô khi bấm nút trong menu | Không tốn gì khi không dùng | Mất điểm chính: tự gặp lại từ |

## Người dùng thấy gì

- Từ đã lưu có gạch chân màu nhấn và nền rất nhạt.
- Rê chuột 300 ms: hộp nhỏ hiện từ gốc, nghĩa đầu tiên, nút nghe, link "Mở thẻ". Rời chuột, cuộn hoặc Esc thì ẩn. Bấm vào từ vẫn là hành vi của trang.
- Cài đặt extension có công tắc "Tô từ đã lưu", mặc định bật. "Bật trên trang này" ở menu tắt cả phần tô.

## Từ nào được tô

- Thẻ chưa xoá của người dùng, tối đa 3.000 thẻ mới nhất.
- **Bỏ thẻ của bộ từ thông dụng** (`meaning_source = 'bo-san'`): các từ như "make", "good" có ở mọi dòng, tô hết thì trang không đọc được.
- **Bỏ thẻ đã nhớ chắc** (`stability` từ 90 ngày).
- Khớp cả dạng chia theo quy tắc (banks, saved, running) bằng cùng luật với `candidates()` của API. Dạng bất quy tắc (went) chỉ khớp khi người dùng lưu đúng dạng đó. Cụm từ tối đa 5 từ phải khớp nguyên văn.

## Kỹ thuật

- API mới `GET /words`: trả `id`, `word`, `lemma`, nghĩa đầu tiên của các thẻ trên. Không cần migration, dùng index `cards_user_seq`.
- Service worker của extension tải danh sách nhiều nhất 6 giờ một lần và lưu trong `chrome.storage.local`. Thẻ vừa lưu được thêm vào ngay; thẻ xoá hoặc sửa trên web có thể trễ tới 6 giờ. Đăng xuất thì xoá danh sách.
- Content script quét chữ theo từng đoạn lúc trình duyệt rảnh; trang đổi nội dung thì quét lại phần mới, gộp mỗi giây. Dừng ở 500 chỗ tô mỗi trang.
- Bỏ qua: ô nhập, vùng soạn thảo, `code`, `pre`, `script`, `style`, popup của extension, đoạn chữ có dấu tiếng Việt, trang có `lang="vi"`.
- Hộp nghĩa nằm trong Shadow DOM, dữ liệu chỉ hiện dạng text.
- Trình duyệt không có API này thì extension không tô, các phần khác vẫn chạy.

## Riêng tư

- Nội dung trang không gửi đi đâu; so khớp trên máy.
- Danh sách tô là của cả tài liệu, nên script của trang có thể đọc được từ nào đang được tô trên chính trang đó. Trang không thấy nghĩa hay phần còn lại của danh sách. Ghi vào trang Quyền riêng tư; ai không muốn thì tắt.

## Kiểm tra

Test: `GET /words` theo `user_id`, bỏ bộ có sẵn và thẻ nhớ chắc; khớp dạng chia, cụm từ, không khớp giữa từ; bỏ qua vùng cấm và chữ Việt; giới hạn 500; công tắc và trang đã tắt; xoá khi đăng xuất.

Đo trên trình duyệt thật: một bài dài khoảng 10.000 từ với 3.000 thẻ, không có tác vụ nào chặn trang quá 50 ms.

Việc đầu tiên khi làm là thử nhanh API tô từ content script thật; không chạy được thì dừng và bàn lại.

## Triển khai (hỏi trước từng bước)

Deploy API trước, deploy web (trang Quyền riêng tư), rồi gắn tag phát hành extension. Extension cũ vẫn chạy bình thường.

Sau khi làm: cập nhật `docs/frd.md`, `docs/screens.md`, `docs/roadmap.md`.
