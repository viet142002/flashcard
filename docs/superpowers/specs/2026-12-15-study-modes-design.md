# Ba kiểu học trên web: Gõ từ, Trắc nghiệm, Nghe

Ngày 15/12/2026. Yêu cầu: FR-10, FR-11, FR-12; màn A2, A3, A4. Trạng thái: chờ duyệt.

## Mục đích

Web mới chỉ có Lật thẻ. Thêm ba kiểu học để việc ôn hằng ngày bắt người học tự nhớ ra từ, chọn đúng nghĩa và nghe ra từ.

Gõ từ và Trắc nghiệm vốn thuộc giai đoạn 4; chủ dự án cho làm sớm trên web, trước Android.

## Không làm

- App Android, extension, nhập/xuất (FR-15).
- Đổi API, schema D1, schema Dexie; thêm dependency.
- Trộn nhiều kiểu trong một phiên, chọn bộ trước khi học, nút "tôi trả lời đúng" để sửa điểm.
- Deploy (hỏi riêng).

## Phương án đã xét

| Phương án | Được | Mất |
| --- | --- | --- |
| **1. Một phiên chung, đổi mặt hỏi theo kiểu (đã chọn)** | Hàng đợi, lưu kết quả, chống chấm trùng ở một chỗ | Phải sửa phiên Lật thẻ đang chạy |
| 2. Ba trang riêng | Không đụng Lật thẻ | Chép ba lần logic phiên |
| 3. Một phiên trộn kiểu | Đỡ chán | Lệch docs, khó kiểm thử |

## Yêu cầu chung

| # | Yêu cầu |
| --- | --- |
| C1 | Route `/review` là Lật thẻ; `/review/type`, `/review/choice`, `/review/listen` là ba kiểu mới. |
| C2 | Màn Hôm nay thay dòng "sắp có" bằng ba nút Gõ từ, Trắc nghiệm, Nghe. Bấm một lần là tới câu đầu tiên. |
| C3 | Còn hàng đợi hôm nay (đến hạn và thẻ mới, tối đa 20 thẻ mới): học đúng hàng đợi đó. Đúng = Được (3), sai = Quên (1). |
| C4 | Hàng đợi trống: ba nút vẫn bấm được, học toàn bộ thẻ theo thứ tự ngẫu nhiên, ghi "Luyện tập, không đổi lịch ôn". Không ghi `review_state`, `review_log`, không tính vào chuỗi ngày. Lật thẻ giữ hành vi cũ. |
| C5 | Kết quả được lưu ngay khi trả lời. Một câu chỉ chấm một lần. Lưu lỗi thì báo lỗi và cho trả lời lại. |
| C6 | `review_logs.mode` ghi `flip`, `type`, `choice`, `listen`. |
| C7 | Sau khi trả lời: đúng/sai bằng cả màu và biểu tượng, hiện từ, phiên âm, các nghĩa, câu gốc, nút nghe; nút "Tiếp" (Enter). |
| C8 | Màn kết quả dùng chung: số thẻ, tỉ lệ đúng, từ sai. "Ôn lại từ đã quên" học lại cùng kiểu, không đổi lịch. |
| C9 | Đủ 4 trạng thái; thoát giữa chừng giữ kết quả đã chấm; thẻ bị xoá trong lúc học thì bỏ qua. |

## Gõ từ (FR-10)

- Hỏi: các nghĩa tiếng Việt, kèm câu gốc đã che từ (nếu có). Không hiện phiên âm.
- Trả lời: ô nhập tự nhận focus, tắt tự sửa và tự viết hoa. Enter để chấm; ô trống không chấm. Nút "Không biết" tính là sai.
- Đúng khi trùng `word` hoặc `lemma`, không phân biệt hoa thường, bỏ khoảng trắng thừa.
- Sai: tô ký tự thừa hoặc sai trong chữ đã gõ, tô ký tự thiếu trong từ đúng (so theo chuỗi con chung dài nhất, nên gõ thiếu một chữ không làm đỏ cả phần sau).
- Thẻ không có nghĩa nào: không đưa vào phiên.

## Trắc nghiệm (FR-11)

- Hỏi: từ, phiên âm, nút nghe.
- Đáp án: nghĩa đầu của thẻ cùng tối đa 3 nghĩa đầu của thẻ khác (lấy trong mọi thẻ chưa xoá), không trùng nhau và không trùng nghĩa nào của thẻ đang hỏi; xáo trộn.
- Bấm một đáp án hoặc phím 1–4 là chấm; tô đáp án đúng, và đáp án đã chọn nếu sai.
- Mở khi có ít nhất 4 nghĩa đầu khác nhau. Chưa đủ thì nút bị khoá và ghi "Cần ít nhất 4 thẻ có nghĩa khác nhau".
- Thẻ không có nghĩa nào: không đưa vào phiên.

## Nghe (FR-12)

- Hỏi: tự đọc từ khi câu hiện ra, có nút nghe lại. Ẩn từ, phiên âm, nghĩa, câu gốc.
- Trả lời và chấm: như Gõ từ.
- Phím R nghe lại khi con trỏ không ở trong ô nhập (trong ô nhập thì R là chữ).
- Trình duyệt không có Web Speech API: nút Nghe bị khoá và nói lý do. Trình duyệt chặn đọc tự động thì người học bấm nút loa.

## Cấu trúc (người làm được điều chỉnh)

- `pages/Review.tsx`: phiên chung (hàng đợi, lưu, kết quả, lỗi).
- `components/study/`: mặt hỏi của Lật thẻ, gõ (dùng cho cả Gõ từ và Nghe), Trắc nghiệm.
- `lib/answer.ts`: so đáp án, tìm ký tự sai, chọn đáp án nhiễu. Hàm thuần.
- `lib/study.ts`: thêm điều kiện mở Trắc nghiệm. `lib/store.ts`: `recordReview` nhận `mode`.

## Nghiệm thu

1. Test cũ của Lật thẻ xanh.
2. Còn 2 thẻ đến hạn, gõ đúng một, sai một: lịch hai thẻ đổi như bấm Được và Quên; `review_logs.mode = 'type'`; đồng bộ lên server được.
3. `  Bank ` khớp `bank`; `went` và `go` đều được cho thẻ `went`/`go`; gõ `bnk` chỉ đánh dấu thiếu `a`.
4. 3 thẻ: Trắc nghiệm khoá và nói lý do. 4 nghĩa khác nhau: mở, đủ 4 đáp án, đúng một đáp án đúng.
5. Nghe: chữ cần đoán không có trên màn trước khi trả lời.
6. Hàng đợi trống: ba kiểu vẫn học được; `review_states` và `review_logs` không đổi.
7. Bấm Enter hoặc đáp án hai lần thật nhanh chỉ ghi một lượt.
8. `npm run typecheck`, `npm test`, `npm run build` xanh; thử tay trên trình duyệt ở bề rộng điện thoại và từ 900 px.

## Docs sửa cùng code

`docs/screens.md` (A2, A3), `docs/frd.md` (giá trị `mode`, kế hoạch giai đoạn), `AGENTS.md` mục 5 (ghi việc làm sớm).

## Quyết định tôi tự chọn (xem lại khi duyệt)

1. Thẻ mới trong hàng đợi cũng được chấm như thẻ đến hạn và tính vào 20 thẻ mới. Gặp lần đầu ở Gõ từ hoặc Nghe thì dễ bị chấm Quên.
2. Luyện tập không tính chuỗi ngày.
3. Chấp nhận cả `lemma` khi gõ.
4. Luyện tập lấy toàn bộ thẻ, không chia vòng; thoát bằng ✕.
