# Draft yêu cầu thiết kế màn hình: extension, web, app

Dec 9, 2026 · @Nguyễn Quốc Việt

## Danh sách màn hình

Bản nháp gồm 18 màn hình: 5 trên extension, 9 dùng chung cho web và app Android, 4 chỉ có trên web. Mã FR trỏ về [tài liệu phân tích và FRD](frd.md).

| Mã | Màn hình | Nền tảng | Yêu cầu |
| --- | --- | --- | --- |
| E1 | Icon khi bôi đen | Extension | FR-02 |
| E2 | Popup tra và lưu từ | Extension | FR-02 đến FR-07, FR-12, FR-17 |
| E3 | Menu trên thanh công cụ | Extension | FR-01 |
| E4 | Cài đặt extension | Extension | FR-02 |
| E5 | Từ đã lưu trên trang | Extension | FR-29 |
| A1 | Đăng nhập | Web, app | FR-01 |
| A2 | Hôm nay | Web, app | FR-09, FR-13 |
| A3 | Phiên ôn | Web, app | FR-09 đến FR-12 |
| A4 | Kết quả phiên ôn | Web, app | FR-09 |
| A5 | Danh sách thẻ | Web, app | FR-08 |
| A6 | Chi tiết và sửa thẻ | Web, app | FR-05, FR-08 |
| A7 | Bộ thẻ và tag | Web, app | FR-08 |
| A8 | Nhập và xuất | Web, app | FR-15 |
| A9 | Cài đặt và tài khoản | Web, app | FR-14, FR-16 |
| A10 | Gõ chữ | Web | FR-20 |
| A11 | Quản trị | Web | FR-28 |
| A12 | Giới thiệu | Web | FR-33 |
| A13 | Hướng dẫn | Web | FR-34 |
| A14 | Danh sách bài báo | Web | FR-35 |
| A15 | Đọc bài | Web | FR-35, FR-36 |

### Quy ước chung

- Từ và câu tiếng Anh dùng kiểu chữ có chân có sẵn trên máy; từ đang học được tô trong câu, hoặc che thành chỗ trống. Phần tiếng Việt giữ kiểu chữ hệ thống.

- Giao diện tiếng Việt; có chế độ sáng và tối theo hệ thống (đề xuất).
- Màn hình có dữ liệu phải thiết kế đủ 4 trạng thái: đang tải, trống, lỗi, bình thường.
- Thao tác xoá luôn hỏi lại; xoá một thẻ cho hoàn tác trong 5 giây.
- Web không dùng viền: khối tách nhau bằng màu nền và khoảng cách; ô nhập tô nền, có viền xanh khi focus bằng bàn phím. Hộp thoại là hộp thoại modal của trình duyệt (giữ focus, đóng thì trả focus). Màn không có mục riêng thì sáng mục dẫn tới nó (Bộ thẻ, Nhập và xuất: Thẻ; phiên ôn: Hôm nay).
- Web rộng từ 900 px dùng thanh bên; hẹp hơn và app dùng thanh dưới gồm Hôm nay, Thẻ, Cài đặt (web thêm Gõ chữ).
- Web cài được như app (FR-21), tên "Flashcard", icon hai thẻ chồng trên nền chàm; extension dùng cùng icon. Đã mở một lần thì mất mạng vẫn mở được; bản mới có hiệu lực ở lần mở sau.
- Thanh dưới trên web là thanh nổi nền kính: mỗi mục là một nút tròn có biểu tượng; mục đang chọn tô màu và mở ra kèm tên. Trình đọc màn hình vẫn đọc tên mọi mục.

## Extension

Popup phải lưu được thẻ bằng một lần bấm sau khi nghĩa hiện ra.

### E1. Icon khi bôi đen

- Icon ngôi sao 24×24 px hiện cạnh cuối vùng chọn, không che chữ đang chọn. Chỉ hiện sau khi người dùng thả chuột (đang kéo thì chưa hiện).
- Bấm icon mở E2; bấm ra ngoài hoặc cuộn xa thì ẩn.
- Kiểu tự động: bỏ qua icon, mở E2 sau N ms (tối đa 5 từ).

### E2. Popup tra và lưu từ

```text
┌──────────────────────────────────┐
│ bank   /bæŋk/   🔊   danh từ   ✕ │
│ …on the [bank] of the river.     │
├──────────────────────────────────┤
│ [x] bờ sông              [AI]  ✎ │
│ [ ] ngân hàng                  ✎ │
│ [ ] dãy, hàng                  ✎ │
│ + Tự gõ nghĩa                    │
│ Ví dụ: The river burst its banks.│
├──────────────────────────────────┤
│ Bộ: [Đọc báo ▾]   Tag: [+]       │
│                       [ Lưu thẻ ]│
└──────────────────────────────────┘
```

- Rộng 360 px, cao tối đa 480 px và không quá chỗ trống ở phía popup mở, nên nội dung đến sau (AI) không làm popup tràn màn hình. Tự lật vị trí khi sát mép; hai phía đều chật thì dán vào mép màn hình, cao tối đa 260 px.
- Đầu popup (từ, phiên âm, nghe, đóng) và chân popup đứng yên; chỉ phần giữa cuộn.
- Không viền, cùng màu với web.
- Cho chọn nhiều nghĩa bằng ô tích; một thẻ lưu tất cả nghĩa đã chọn. Bấm cả dòng để tích.
- Mặc định hiện nghĩa AI và 3 nghĩa từ điển đầu; còn lại nằm sau nút "Xem thêm". Trong lúc chờ AI có sẵn một dòng ở đầu danh sách, nghĩa AI thế vào dòng đó.
- Nghĩa từ điển hiện trước, nghĩa AI cập nhật sau mà không làm đổi lựa chọn người dùng đã bấm.
- Khi AI trả về, hiện bản dịch tiếng Việt ngay dưới câu đang đọc và dưới câu ví dụ.
- Bản dịch câu được lưu cùng thẻ; web hiện nó ở mặt đáp án khi ôn và cho sửa ở chi tiết thẻ.
- Enter để lưu, Esc để đóng.
- Popup không có dòng nguồn; nguồn từ điển ghi ở trang cài đặt.
- Từ loại hiện dạng nhãn. Ô chọn bộ và tag ẩn mặc định, mở bằng nút mang tên bộ ở chân popup; không mở thì lưu vào bộ mặc định.
- Nút nghe là icon loa (cả ở web).
- Nút đang chạy (Lưu, Hoàn tác, Đăng nhập) hiện vòng xoay ngay trên nút và bị khoá; kết quả lưu hiện ngay tại chỗ nút Lưu.

| Trạng thái | Hiển thị |
| --- | --- |
| Đang chờ AI | Nghĩa từ điển kèm dòng "AI đang chọn nghĩa…" |
| Hết lượt AI | Nghĩa từ điển, ghi chú "Hết lượt AI hôm nay" |
| Không tìm thấy | Ô tự gõ đã được chọn sẵn |
| Từ đã lưu (cùng từ gốc, mọi bộ) | Cảnh báo kèm nghĩa cũ, chọn "Thêm vào thẻ cũ" (mặc định, phím Enter) hoặc "Tạo thẻ mới" |
| Máy chủ hết lượt (429) | "Máy chủ đã hết lượt hôm nay, thử lại sau." |
| Nghĩa dài quá 2000 ký tự | Khoá nút lưu và nói lý do; ô nghĩa và ô tag tối đa 500 ký tự |
| Chưa đăng nhập | Nút "Đăng nhập bằng Google" |
| Mất mạng | Báo lỗi và nút thử lại |
| Đã lưu | "Đã lưu vào Đọc báo" kèm nút Hoàn tác |

### E3. Menu trên thanh công cụ

- Tài khoản, số lượt AI còn lại, số thẻ đến hạn (lấy từ `GET /me/summary`, cùng cách đếm với màn Hôm nay).
- Thứ tự từ trên xuống: tài khoản, số thẻ đến hạn (cỡ lớn), nút "Mở web để ôn" (nút chính), lượt AI, công tắc trang, 5 từ lưu gần nhất (mỗi từ một dòng).
- Công tắc "Bật trên trang này".
- Cài đặt là nút bánh răng cạnh tên tài khoản.
- Khi GitHub có bản phát hành mới hơn (hỏi tối đa mỗi ngày một lần) thì hiện nút "Có bản mới X, tải về".
- 5 thẻ lưu gần nhất, nút mở web để ôn.

### E4. Cài đặt extension

Chia khối: Popup tra từ, Giọng đọc, Trang đã tắt, Tài khoản. Menu và trang cài đặt dùng chung màu, nút và chế độ tối với popup. Thanh thời gian chờ hiện số ms. Khi đọc trang: công tắc "Tô từ đã lưu", mặc định bật. Trang đã tắt: Enter hoặc "Thêm" để thêm, "Bật lại" để bỏ khỏi danh sách.

| Mục | Điều khiển | Mặc định |
| --- | --- | --- |
| Kiểu hiện popup | Bấm icon / Tự động | Bấm icon |
| Thời gian chờ N | Thanh trượt 200–2.000 ms, chỉ bật ở kiểu Tự động | 500 ms |
| Bộ thẻ mặc định | Danh sách chọn | Bộ dùng gần nhất; lần đầu là "Chung" |
| Trang đã tắt | Danh sách, thêm và xoá | Trống |
| Giọng đọc | Danh sách giọng tiếng Anh của trình duyệt, nút nghe thử | Giọng Mỹ mặc định |
| Tốc độ đọc | Thanh trượt 0,5–1,5 | 1 |
| Tài khoản | Đăng xuất |  |

### E5. Từ đã lưu trên trang

- Từ đã lưu có gạch chân màu nhấn và nền rất nhạt. Ô nhập, vùng soạn thảo, khối mã và đoạn tiếng Việt không tô.
- Rê chuột 300 ms lên từ: hộp nhỏ có từ (bấm vào để mở thẻ), nghĩa đầu tiên, nút nghe, nút dấu tích "Đã thuộc". Bấm dấu tích thì hết tô, hiện thông báo góc phải dưới kèm "Hoàn tác" trong 6 giây (FR-32). Rời chuột, cuộn, bấm chỗ khác hoặc Esc thì ẩn. Popup tra từ đang mở thì không hiện. Bấm vào từ vẫn là hành vi của trang.
- "Bật trên trang này" ở menu tắt cả phần tô.

## Web và app: ôn tập

Từ lúc mở app đến thẻ đầu tiên chỉ cần một lần bấm.

### A1. Đăng nhập

- Tên app, tiêu đề "Thẻ từ vựng từ trang bạn đang đọc", một câu giới thiệu, nút "Đăng nhập bằng Google", dòng "Chỉ email được mời mới đăng nhập được", link Giới thiệu, Hướng dẫn, Quyền riêng tư.
- Kèm một thẻ ví dụ (câu chứa từ, phiên âm, nghĩa, "Đã lưu thành thẻ"). Từ 900 px: thẻ ví dụ trên nền chàm bên trái, phần đăng nhập bên phải. Hẹp hơn: phần đăng nhập ở trên.
- Trang quyền riêng tư (`#/privacy`) mở được khi chưa đăng nhập; chỉ ghi những gì code đang làm.
- Lỗi: đăng nhập thất bại, hoặc email chưa được mời.

### A2. Hôm nay

```text
┌────────────────────────────┐
│ Hôm nay            ⟳ đã đb │
│                            │
│        12 thẻ đến hạn      │
│        [ Bắt đầu ôn ]      │
│  Gõ từ · Trắc nghiệm · Nghe│
│                            │
│ Chuỗi ngày: 4              │
│ Theo bộ: Đọc báo 8, IT 4   │
├────────────────────────────┤
│  Hôm nay    Thẻ    Cài đặt │
└────────────────────────────┘
```

- Từ trên xuống: tiêu đề kèm "Chuỗi N ngày"; khối số thẻ đến hạn với nút "Bắt đầu ôn"; ba ô Gõ từ, Trắc nghiệm, Nghe có icon; danh sách "Theo bộ" (bấm thì ôn riêng bộ đó, FR-22); hai ô "Tỉ lệ nhớ" và "Ngày mai"; mục mở rộng "Xem thống kê đầy đủ". Ở danh sách thẻ, khi đang lọc theo bộ hoặc tag có link "Ôn phần đang lọc".
- Trống: chưa có thẻ thì hướng dẫn cài extension hoặc thêm thẻ tay.
- Xong hết: báo giờ có thẻ đến hạn tiếp theo.
- Offline: nhãn "Mất mạng, sẽ đồng bộ sau"; trên điện thoại hiện ở đầu màn hình.
- Dưới nút Bắt đầu ôn (lật thẻ) là ba nút Gõ từ, Trắc nghiệm, Nghe; bấm một lần là tới câu đầu tiên. Ôn xong hết thì ba nút vẫn bấm được, ghi "Luyện tập (không đổi lịch)".
- Nút Trắc nghiệm hoặc Nghe bị khoá thì ghi lý do bên dưới.
- Chuỗi ngày học luôn hiển thị; một ngày được tính khi ôn ít nhất một thẻ, theo giờ trên thiết bị.

### A3. Phiên ôn

```text
┌────────────────────────────┐
│ ✕        3 / 12            │
│                            │
│           bank             │
│         /bæŋk/  🔊         │
│  …on the [bank] of the river │
│                            │
│       [ Hiện đáp án ]      │
├────────────────────────────┤
│ Quên   Khó   Được    Dễ    │
└────────────────────────────┘
```

Mặt hỏi của lật thẻ hiện cả câu gốc, tô từ đang học (kiểu Gõ từ vẫn che từ). Sau khi chấm có nút "Hoàn tác lần chấm" (phím Z), chỉ lấy lại được lần gần nhất (FR-23). Ôn theo bộ hoặc tag thì ghi tên phần đang ôn. Dưới 900 px, trong phiên ôn thanh điều hướng ẩn đi và nút chấm nằm sát đáy màn hình.

Bố cục phiên ôn: thẻ chiếm hết chiều cao còn lại, phần trả lời nằm sát đáy. Trên đầu thẻ là nhãn "Thẻ mới" hoặc "Ôn lại" kèm tên bộ. Mặt hỏi có "Nghe chậm" và "Chạm thẻ để xem nghĩa"; mặt đáp án tách khối "Câu bạn đã đọc" và "Ví dụ". Gõ từ và Nghe: "Kiểm tra" là nút chính, "Không biết" là nút chữ không nền. Trắc nghiệm hiện câu gốc trên thẻ, đáp án không đánh số (phím 1–4 vẫn dùng được).

Lật thẻ có nút "Việt → Anh" cạnh tên bộ (FR-30): bật thì mặt hỏi là nghĩa và câu gốc đã che từ, dòng nhắc "Chạm thẻ để xem từ"; không hiện phiên âm, nút nghe và phím R không đọc cho tới khi lật.

Bốn nút chấm chỉ hiện sau khi lật thẻ. Mỗi nút có nền màu riêng, ghi sau bao lâu thẻ quay lại và phím tắt (ẩn phím trên màn cảm ứng).

| Kiểu | Mặt hỏi | Trả lời | Phản hồi |
| --- | --- | --- | --- |
| Lật thẻ | Từ | Tự nhớ rồi lật | Tự chấm 4 mức |
| Gõ lại từ | Nghĩa tiếng Việt | Ô nhập | Tô chỗ sai, hiện từ đúng |
| Trắc nghiệm | Từ | Chọn 1 trong 4 nghĩa | Xanh hoặc đỏ kèm biểu tượng |
| Nghe | Phát âm, ẩn chữ | Gõ từ nghe được | Hiện từ và nghĩa |

- Phím tắt trên web: Space lật thẻ, phím 1–4 để chấm, R nghe lại.
- Gõ lại, trắc nghiệm, nghe tự chấm thẻ đến hạn (đúng = Được, sai = Quên); thẻ chưa đến hạn không đổi lịch.
- Chưa đủ 4 thẻ có nghĩa đầu khác nhau thì khoá Trắc nghiệm và nói lý do.
- Gõ lại từ, trắc nghiệm, nghe học hàng đợi hôm nay. Hàng đợi trống thì luyện toàn bộ thẻ, thứ tự ngẫu nhiên, không ghi lịch, không tính chuỗi ngày.
- Gõ lại từ: hiện thêm câu gốc đã che từ; chấp nhận cả dạng gốc; có nút "Không biết" (tính là sai).
- Trình duyệt không có Web Speech API thì khoá Nghe.
- Sau khi trả lời Gõ lại từ hoặc Nghe: một thẻ kết quả gồm đúng/sai, từ đúng (tô chữ thiếu), chữ đã gõ, nghĩa, câu gốc. Trắc nghiệm chỉ thêm câu gốc vì từ và nghĩa đã có trên màn.
- Thoát giữa chừng vẫn giữ kết quả các thẻ đã chấm.

### A4. Kết quả phiên ôn

- Tỉ lệ đúng cỡ lớn kèm "đúng X trên Y thẻ", danh sách từ đã quên, mỗi từ kèm nghĩa, câu và nút nghe; các nút nằm cuối màn.
- Nút "Ôn lại từ đã quên" và "Về Hôm nay".

## Web và app: quản lý và cài đặt

Mọi thẻ đều tìm, sửa và xuất ra được.

### A5. Danh sách thẻ

- Đầu trang: tiêu đề, nút thêm thẻ, nút ⋮ (Chọn nhiều, Bộ thẻ và tag, Nhập và xuất). Dưới đó là ô tìm, nút lọc, và chip nhanh: Tất cả, Đến hạn, Mới, Hay quên.
- Ô tìm theo từ hoặc nghĩa; lọc theo bộ, tag, trạng thái (mới, đang học, đến hạn, hay quên). Bộ lọc và sắp xếp nằm trong bảng lọc (điện thoại: trượt từ dưới). Gõ không dấu vẫn tìm ra nghĩa có dấu; gõ có dấu thì khớp đúng dấu.
- Hộp thêm thẻ: từ đã có thì bấm Lưu sẽ cảnh báo, chọn "Thêm vào thẻ cũ" hoặc "Tạo thẻ mới".
- Hộp thêm thẻ: con trỏ sẵn ở ô Từ, Esc đóng. Thẻ lưu dạng gốc mà từ điển trả về; đổi từ thì bỏ gợi ý, phiên âm và ví dụ của từ cũ.
- Mỗi dòng: từ, nghĩa chính, bộ, ngày ôn tới.
- Mỗi thẻ là một khối: từ (chấm đỏ nếu đến hạn), nghĩa, bộ và ngày ôn, nút nghe. Sắp xếp theo: mới sửa (mặc định), A–Z, đến hạn sớm, quên nhiều. Ô tích chỉ hiện ở chế độ "Chọn nhiều", kèm "Chọn tất cả N thẻ" và nút "Xong".
- Mỗi trang 20 thẻ, đổi bộ lọc thì về trang 1. Đầu trang và bộ lọc đứng yên, chỉ danh sách cuộn.
- Nút thêm thẻ tay (gợi ý nghĩa và phiên âm từ từ điển); chọn nhiều để chuyển bộ hoặc xoá.
- Trạng thái trống và trạng thái không có kết quả tìm kiếm khác nhau.

### A6. Chi tiết và sửa thẻ

- Các ô: từ, các nghĩa, phiên âm, ví dụ, câu gốc, link trang, bộ, tag.
- Nút nghe, nút mở trang gốc, nút xoá.
- Lịch sử ôn: số lần ôn, số lần quên, ngày ôn tới.
- Rời màn hình khi chưa lưu thì hỏi lại.

- Đầu trang là icon quay lại, mở trang gốc, xoá; dưới là từ cỡ lớn, phiên âm, lịch sử ôn. Các ô chia nhóm Nghĩa, Từ, Ngữ cảnh, Phân loại, một cột; nút Lưu ghim ở đáy.
- Thẻ quá hạn ghi "Đến hạn", không ghi ngày đã qua (cả ở danh sách).

### A7. Bộ thẻ và tag

- Tạo, đổi tên, xoá; hiện số thẻ mỗi bộ.
- Đầu trang: nút về danh sách thẻ, tiêu đề, nút "Bộ mới" (hộp thoại). Dưới 900 px chia hai tab "Bộ thẻ" và "Tag" (`?tab=tags`); rộng hơn hiện cả hai.
- Mỗi bộ và tag là một thẻ: tên (bấm để xem thẻ đã lọc), số thẻ, số đến hạn, nhãn "Đang chia sẻ". Bộ có thẻ đến hạn có một nút "Ôn". Đổi tên, chia sẻ, xoá nằm sau nút ⋮, mở bảng thao tác (điện thoại: trượt từ dưới). Link của bộ đã xoá hiện thành một thẻ riêng có nút "Thu hồi".
- Xoá bộ phải chọn: chuyển thẻ sang bộ khác hoặc xoá cả thẻ.
- Bộ "Chung" đổi tên được nhưng không xoá được.

- Chia sẻ (FR-27, cần mạng) nằm trong bảng thao tác của bộ có thẻ. Bộ đang chia sẻ thì bảng hiện link, "Chép link", "Cập nhật nội dung link", "Thu hồi link" (có hỏi lại).
- Mở link chia sẻ: tên bộ, số từ, xem trước 10 từ, nút "Thêm vào kho của tôi"; link đã thu hồi hoặc mất mạng thì báo và cho thử lại. Chưa đăng nhập thì đăng nhập xong quay lại đúng link.

### A8. Nhập và xuất

- Đầu màn là khối "Bộ từ thông dụng" với một nút thêm (FR-26). Màn Hôm nay khi chưa có thẻ có link tới đây.
- Nhập CSV: chọn file, ghép cột, xem trước 5 dòng, chọn cách xử lý từ trùng, xem báo cáo dòng lỗi.
- Xuất: chọn bộ, chọn CSV hoặc TSV cho Anki.
- Nhập nhận cả TSV và chữ dán từ Quizlet. Từ trùng: bỏ qua (mặc định), thêm nghĩa vào thẻ cũ, hoặc tạo thẻ mới.
- Mỗi lần nhập tối đa 1.000 dòng và 10 MB. File không chứa lịch ôn.

### A9. Cài đặt và tài khoản

- Chia nhóm: tài khoản và đồng bộ; Học tập (thẻ mới, lượt AI); Giọng đọc; Dữ liệu (nhập xuất, quyền riêng tư, nguồn từ điển); đăng xuất và xoá tài khoản.
- Mức nhớ mục tiêu: 85%, 90% (mặc định), 95%; riêng từng thiết bị.
- Số thẻ mới mỗi ngày (0–100, mặc định 20): nút − và + lưu ngay, số gõ tay lưu khi Enter hoặc rời ô; cần mạng.
- Xoá tài khoản: hộp xác nhận yêu cầu gõ lại email; xong thì xoá dữ liệu trên máy và về màn đăng nhập. Lỗi mạng thì giữ nguyên và báo.
- Màn Hôm nay và Thẻ khi chưa có thẻ có link "Tải extension".
- Nhắc ôn: công tắc "Nhắc hằng ngày" và "Giờ nhắc" (bước 15 phút, mặc định 20:00), riêng từng thiết bị. Trình duyệt không hỗ trợ hoặc chặn quyền thì nói cách xử lý; iPhone phải thêm web vào màn hình chính trước.
- Giọng đọc Anh hoặc Mỹ, chọn giọng cụ thể trong danh sách giọng tiếng Anh của thiết bị (lưu riêng từng thiết bị), tốc độ đọc.
- Số lượt AI đã dùng hôm nay, thời điểm đồng bộ cuối.
- Các mục nằm chung một khung, cách nhau bằng đường kẻ. Lượt AI tải lỗi thì có nút Thử lại.
- Ghi nguồn từ điển, đăng xuất, xoá tài khoản (phải gõ lại email để xác nhận).

### A6. Đã thuộc (FR-32)

Chi tiết thẻ có nút "Đánh dấu đã thuộc" hoặc "Học lại", lưu ngay, không đụng phần đang sửa. Danh sách thẻ ghi "Đã thuộc" thay cho lịch ôn.

### A11. Quản trị

- Chỉ admin thấy dòng "Quản trị" trong Cài đặt; người khác mở thẳng địa chỉ thì thấy "Bạn không có quyền quản trị.". Cần mạng.
- Khối "AI hôm nay": lượt cả nhóm đã dùng và còn khoảng bao nhiêu; mỗi thành viên có dòng "Hôm nay dùng X, còn Y".
- Ô email và nút "Mời". Mỗi thành viên một dòng: email, ghi chú (Admin, Chưa đăng nhập, Đã khoá), ô lượt AI mỗi ngày (lưu khi Enter hoặc rời ô), nút "Khoá" hoặc "Mở khoá". Màn hẹp thì email chiếm riêng một dòng.
- Khoá thì hỏi lại. Admin không có nút khoá.

### A12. Giới thiệu

- Trang riêng ở `/about/` (`web/about/index.html`), không nạp app. Hiệu ứng, bố cục nằm trong `web/public/about/assets/`, chép từ bộ kit của skill `design-taste-frontend`: không sửa tay các file này.
- Thứ tự: mở đầu, Thẻ, Lịch ôn, Cách ôn, Trò chơi, Dữ liệu, kết. Mỗi phần cao một màn hình (Cách ôn cao hai).
- Chuyển động: nền chuyển màu và popup tự diễn ở mở đầu; chữ "Gặp lại trước khi quên" bay vào ghép thành câu; phần Trò chơi mở ra theo hình tròn. Cái nào tự chạy đều có nút tạm dừng; giảm chuyển động thì đứng yên.
- Game tự chơi cho tới khi khách bấm "Chơi thử"; cuộn đi thì trở lại tự chơi.
- Chữ Be Vietnam Pro tải từ Google Fonts. Màu theo web, sáng và tối theo hệ thống.
- Đã đăng nhập thì "Đăng nhập" đổi thành "Về Hôm nay".

### A13. Hướng dẫn

- Mục lục dính bên trái, đánh dấu mục đang đọc; màn hẹp thì thành một hàng cuộn ngang dính ở đầu.
- Địa chỉ `chrome://extensions` và `edge://extensions` có nút Chép, vì trình duyệt không cho mở từ link.
- Lối vào hai trang: màn Đăng nhập, nhóm "Trợ giúp" trong Cài đặt; Hướng dẫn còn có ở màn Hôm nay khi chưa có thẻ.

### A14. Danh sách bài báo

`#/read`, mục "Đọc" trên điều hướng. Lọc theo chủ đề (nhớ trên thiết bị). Mỗi bài: ảnh nhỏ bên trái (nếu có; 200×112, màn hẹp 96×72), tiêu đề (màn hẹp tối đa 3 dòng), nguồn, ngày, số phút đọc hoặc "tóm tắt". Nút "Tải thêm". Đủ bốn trạng thái.

### A15. Đọc bài

`#/read/:id`. Nguồn, ngày, tác giả chung một dòng; ảnh bìa 16:9 bên dưới; ảnh hỏng thì ẩn; "Về danh sách" ở đầu và cuối bài; toàn văn, không có ảnh trong bài (ghi rõ ở cuối bài); chú thích ảnh chữ nhỏ có tiền tố "Chú thích ảnh"; nút loa ở cuối đoạn; cuối bài ghi nguồn, link gốc, giấy phép. Bài chỉ có tóm tắt thì có nút "Đọc tại nguồn". Bôi đen mở hộp tra: từ 1100 px đứng cạnh bài, hẹp hơn là tấm ở đáy màn, từ được chọn cuộn lên trên tấm; đóng bằng nút hoặc Esc. Bài đã xoá báo "Bài đã bị xoá".

### Lỗi hiển thị (mọi màn web)

Một màn bị lỗi khi vẽ thì hiện "Có lỗi xảy ra" và nút Tải lại, không hiện chi tiết kỹ thuật.

### A10. Gõ chữ

- Bố cục: thanh điểm (điểm, 3 mạng, chuỗi, nút Âm thanh, Tạm dừng), khung chơi, cột bên hiện nghĩa từ vừa gõ (màn hẹp thì ở trên).
- Cảnh 2D: tàu canh giữ hành tinh ở đáy, có khiên. Vật thể mang từ xuống: 1–5 ký tự là drone, 6–9 là thiên thạch, từ 10 là tàu lớn. Kiểu theo nghĩa dùng chung thiên thạch.
- Gõ đúng: tàu xoay và bắn; xong từ thì nổ, từ vỡ thành các chữ cái, điểm bay lên. Chuỗi 5 và 10 đổi màu đạn.
- Máy tính: khung chơi cao gần hết cửa sổ; khung rộng từ 700 px thì tàu, vật thể và chữ to hơn. Chữ đang gõ nằm trong ô riêng dưới tàu.
- Màn bắt đầu: thấy sẵn bầu trời và tàu, kèm kỷ lục của mức tốc độ đang chọn.
- Để rơi từ: rung, khiên nứt, hiện "từ = nghĩa" 2 giây. Hết mạng: tàu nổ 0,9 giây rồi hiện kết quả.
- Kết quả: điểm, chuỗi dài nhất, số từ, kỷ lục (riêng từng kiểu và tốc độ; ván luyện lại không tính), từ bị rơi.
- Âm thanh tạo trong trình duyệt, mặc định bật, nhớ lựa chọn.
- Giảm chuyển động: bỏ rung, hạt nổ, sao trôi, lửa nhấp nháy.

### Đã chốt và hướng giao diện

- Tối đa 20 thẻ mới mỗi ngày (đổi được, FR-25); thẻ đến hạn ôn lại không bị giới hạn.
- Dưới phần ôn ở màn Hôm nay là thống kê (FR-24): tỉ lệ nhớ, 7 ngày tới, lịch ôn 12 tuần, từ hay quên. Một màu nhấn, ô đậm hơn là ôn nhiều hơn.
- Màn Hôm nay hiển thị chuỗi ngày học.
- Lấy ý tưởng từ Quizlet: thẻ lớn ở giữa, lật khi chạm, thanh tiến độ, các kiểu học bày thành ô chọn, bộ thẻ dạng khối.
- Màu, tên, logo và biểu tượng làm riêng, không sao chép của Quizlet.
