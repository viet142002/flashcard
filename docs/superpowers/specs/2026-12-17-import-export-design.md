# Thiết kế: Nhập và xuất thẻ trên web (FR-15, màn A8)

Ngày 17/12/2026. Trạng thái: chờ duyệt.

## Mục đích

Đưa bộ thẻ có sẵn từ Quizlet hoặc Anki vào app, và lấy thẻ ra được (CSV để sao lưu, TSV để nhập vào Anki).

Đây là việc của giai đoạn 4, làm sớm khi giai đoạn 2 chưa qua cổng. Chủ dự án yêu cầu ngày 17/12/2026. Ghi ngoại lệ này vào `AGENTS.md` và `docs/frd.md` cùng lúc với code.

## Phạm vi

Chỉ `web/`. Không đổi API, D1, extension, không thêm dependency.

Không làm: đọc file `.apkg`, ảnh và âm thanh, mang theo lịch ôn, chọn cách xử lý trùng cho từng dòng.

## Các cách đã cân nhắc

| Cách | Đánh đổi |
| --- | --- |
| **A. Tự viết bộ đọc file text (đã chọn)** | Không thêm dependency; phải test kỹ dấu ngoặc kép và xuống dòng trong ô |
| B. Dùng `papaparse` | Đọc CSV chắc hơn, vẫn phải tự xử lý Anki và Quizlet, thêm dependency |
| C. Đọc thẳng `.apkg` | Cần thư viện giải nén và SQLite WASM; không giúp gì cho Quizlet |

## Màn hình

Route `/import`, tiêu đề "Nhập và xuất", mở bằng link ở màn Thẻ cạnh "Bộ thẻ và tag".

### Nhập

1. Chọn file (`.csv`, `.tsv`, `.txt`) hoặc dán vào ô. File đọc theo UTF-8.
2. Dấu phân cách được tự đoán, đổi tay được (Tab, phẩy, chấm phẩy).
3. Ô "Dòng đầu là tiêu đề", tự bật khi dòng đầu khớp tên cột quen thuộc.
4. Ghép từng cột với: Từ, Nghĩa, Phiên âm, Ví dụ, Câu gốc, Dịch câu, Link, Tag, Bỏ qua. Mặc định cột 1 là Từ, cột 2 là Nghĩa. Bắt buộc có Từ và Nghĩa.
5. Chọn bộ đích (mặc định "Chung").
6. Chọn cách xử lý từ trùng: **Bỏ qua** (mặc định), **Thêm nghĩa vào thẻ cũ**, **Tạo thẻ mới**.
7. Xem trước 5 dòng sau khi đã làm sạch.
8. Bấm Nhập, hiện báo cáo: số thẻ tạo mới, số thẻ thêm nghĩa, số dòng bỏ qua, và từng dòng lỗi kèm số dòng và lý do.

### Xuất

Chọn một bộ hoặc tất cả, rồi "Tải CSV" hoặc "Tải TSV cho Anki". Không có thẻ thì khoá nút và ghi "Chưa có thẻ để xuất". Có trạng thái tải và lỗi như các màn khác.

## Quy tắc đọc

- Dòng `#` ở đầu file (header của Anki) bị bỏ qua. `#separator:` quyết định dấu phân cách. `#tags column:` tự ghép cột đó với Tag.
- Dấu `"` chỉ mở ô trích dẫn khi đứng đầu ô. Dấu `"` giữa ô là ký tự thường.
- Gỡ HTML (`<br>` và thẻ khối thành xuống dòng) khi file có `#html:true` hoặc ô chứa thẻ HTML quen thuộc. Dùng `DOMParser` để lấy text, không chèn HTML vào trang.
- Bỏ `[sound:...]`.
- Bỏ dấu `'` đứng trước `=`, `+`, `-`, `@` (phần vô hiệu hoá công thức do chính app thêm).
- Nhiều nghĩa trong một ô được tách theo xuống dòng. Không tách theo `;` hay `,`.
- Tag tách theo dấu phẩy. File Anki (có header `#`) tách theo khoảng trắng.

## Từ trùng (FR-07)

Trùng khi từ (không phân biệt hoa thường) khớp `word` hoặc `lemma` của một thẻ chưa xoá, ở bất kỳ bộ nào. Hai dòng trùng nhau trong cùng file cũng áp dụng quy tắc này. "Thêm nghĩa" chỉ nối các nghĩa chưa có, giữ nguyên các ô khác của thẻ cũ.

## Ghi dữ liệu

- Thẻ mới: `lemma` là từ viết thường, `meaning_source` là `import`, lịch ôn là thẻ mới.
- Mỗi dòng kiểm bằng `validateCard` sẵn có. Dòng lỗi bị loại, dòng đúng vẫn được nhập.
- Ghi trong một transaction Dexie, đẩy lên server qua hàng đợi sẵn có (lô 20).
- Giới hạn một lần nhập: 1.000 dòng và 2 MB. Vượt thì báo lỗi, không nhập phần nào. 1.000 thẻ tốn khoảng 100 request và dưới 10.000 dòng ghi D1.

## Định dạng xuất

Cả hai định dạng vô hiệu hoá ô bắt đầu bằng `=`, `+`, `-`, `@` (và tab, CR) bằng dấu `'`.

- **CSV:** UTF-8 có BOM, ngăn bằng phẩy, mọi ô trong ngoặc kép. Cột: `word, meaning, ipa, example, source_sentence, sentence_vi, source_url, tags`. Nhiều nghĩa nằm trong một ô, mỗi nghĩa một dòng.
- **TSV cho Anki:** header `#separator:tab`, `#html:true`, `#tags column:6`. Cột: từ, nghĩa, phiên âm, ví dụ, câu gốc, tag. Ô được escape HTML, xuống dòng thành `<br>`, tab thành dấu cách. Khoảng trắng trong một tag thành `_`.

Hệ quả: nghĩa bắt đầu bằng `-` sẽ hiện dấu `'` trong Anki. CSV không mang lịch ôn và lịch sử ôn.

## Code

- `web/src/lib/csv.ts`: đọc và ghi bảng text.
- `web/src/lib/transfer.ts`: làm sạch, ghép cột, phát hiện trùng, tạo nội dung xuất.
- `web/src/lib/store.ts`: thêm một hàm nhập hàng loạt.
- `web/src/pages/Import.tsx`, thêm route trong `App.tsx`, link trong `Cards.tsx`.

## Kiểm tra

- Test: ngoặc kép, xuống dòng trong ô, đoán dấu phân cách, header Anki, gỡ HTML, lọc ô công thức, ba cách xử lý trùng, giới hạn, xuất rồi nhập lại ra cùng dữ liệu.
- `npm run typecheck`, `npm test`, `npm run build` trong `web/`.
- Kiểm tay: một file xuất từ Anki, một đoạn copy từ Quizlet, mở CSV bằng Excel, nhập TSV vào Anki.
