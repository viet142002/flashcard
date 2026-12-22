# Thiết kế: Nâng cấp hình ảnh game Gõ chữ (FR-20)

Ngày 22/12/2026. Trạng thái: đã duyệt.

## Mục đích

Bản hiện tại chơi được nhưng thô: từ là ô chữ rơi trên nền trống, gõ xong thì biến mất ngay, không thấy "bắn". Mục tiêu là mỗi lần gõ đúng đều có phản hồi nhìn thấy và nghe thấy, để người học muốn chơi thêm ván nữa.

Chủ dự án chốt: hình 2D. Mọi lựa chọn khác trong tài liệu này là đề xuất của người viết.

## Phạm vi

Chỉ `web/`. Không đổi API, D1, extension. Không thêm dependency, không thêm file ảnh hay âm thanh.

**Giữ nguyên:** hai kiểu chơi, ba tốc độ, 3 mạng, cách tính điểm và chuỗi, sidebar nghĩa, luyện lại từ bị rơi, tạm dừng, không đổi lịch ôn.

**Không làm:** 3D, trùm, vật phẩm, đợt chơi, nhiều loại súng, bảng xếp hạng, đồng bộ kỷ lục lên server.

**Coi là hỏng nếu:** chữ khó đọc hơn bản cũ, gõ bị trễ, hoặc hiệu ứng che từ đang rơi.

## Các cách đã cân nhắc

| Cách | Đánh đổi |
| --- | --- |
| A. Chỉ CSS và SVG trên DOM | Sửa ít nhất; nhiều hạt nổ và đạn thì tạo nhiều phần tử, dễ giật |
| **B. Canvas vẽ cảnh, DOM giữ chữ (chọn)** | Chữ sắc nét, giữ được test hiện có, hạt nổ rẻ; phải khớp toạ độ giữa hai lớp |
| C. Toàn bộ bằng engine (Phaser, PixiJS) | Có sẵn hạt và âm thanh; thêm dependency lớn, phải viết lại màn và test |

Chọn B vì game chỉ có một cảnh và vài loại vật thể, chưa cần engine.

## Cảnh chơi

Chủ đề: tàu canh giữ hành tinh. Mỗi từ do một vật thể mang xuống.

```
 Điểm 128   ● ● ○   Chuỗi 6           [Âm thanh] [Tạm dừng]
┌──────────────────────────────────────────────┐
│  ·        .            ·          .          │  nền sao trôi chậm
│      <=O=>                    /####\         │  vật thể
│       cat          ·         elaborate       │  chữ ngay dưới vật thể
│                 *  +12  *                    │  nổ, điểm bay lên
│                    |                         │  đạn
│    . - - - - - - - ^ - - - - - - - - .       │  tàu và khiên
│                    ca                        │  chữ đang gõ
└──────────────────────────────────────────────┘
```

### Hình vẽ

Vẽ bằng nét vector trong code (`Path2D`), hình tự thiết kế.

- **Tàu:** đứng giữa đáy, xoay mũi về từ đang nhắm, có lửa đuôi nhấp nháy.
- **Khiên:** vòng cung trên tàu. Mất mạng thì mờ và nứt dần (3 mức theo số mạng).
- **Vật thể**, chọn theo độ dài từ tiếng Anh: 1–5 ký tự là drone, 6–9 là thiên thạch, từ 10 là tàu lớn. Chỉ khác hình, không đổi luật.
- **Kiểu theo nghĩa:** mọi vật thể dùng chung hình thiên thạch, để hình không gợi ý độ dài từ.
- **Màu:** lấy từ biến CSS. Theo hệ thống: tối là trời đêm, sáng là trời nhạt.

### Phản hồi theo hành động

| Khi | Hình | Âm thanh |
| --- | --- | --- |
| Gõ đúng một ký tự | Tàu xoay, bắn một tia; vật thể chớp sáng | Tiếng "tạch" ngắn |
| Gõ xong từ | Chữ biến mất ngay; tia lớn, vật thể nổ thành hạt; "+điểm" bay lên | Tiếng nổ |
| Chuỗi đạt 5 và 10 | Đạn và lửa đuôi đổi màu; số chuỗi nảy lên | Nốt cao dần |
| Gõ sai | Nháy viền đỏ như hiện nay; tàu giật nhẹ | Tiếng trầm ngắn |
| Để rơi một từ | Vật thể đâm khiên, rung màn hình 0,25 giây; hiện "từ = nghĩa" trong 2 giây tại chỗ rơi | Tiếng va |
| Hết mạng | Tàu nổ, chờ 0,9 giây rồi mới hiện bảng kết quả | Chuỗi nốt đi xuống |
| Phá kỷ lục | Bảng kết quả ghi "Kỷ lục mới" | Không |

Hiệu ứng không bao giờ chặn phím: luật chơi cập nhật ngay khi gõ, hình chạy theo sau. Trong 0,9 giây kết thúc ván, phím gõ bị bỏ qua.

### Kỷ lục

Lưu điểm cao nhất trong `localStorage`, riêng cho từng cặp kiểu chơi và tốc độ. Ván luyện lại từ bị rơi không tính kỷ lục. Đăng xuất thì xoá (`clearLocal`).

### Âm thanh

Tạo bằng Web Audio API, âm lượng nhỏ. Mặc định bật, có nút tắt trên thanh điểm, nhớ lựa chọn trong `localStorage`. Trình duyệt không hỗ trợ thì game chơi im lặng, không báo lỗi.

### Giảm chuyển động

Khi hệ thống bật "giảm chuyển động": bỏ rung, hạt nổ, sao trôi, lửa nhấp nháy và tàu giật. Vẫn giữ tia bắn mờ dần, điểm và nghĩa của từ bị rơi.

## Cấu trúc code

| File | Việc |
| --- | --- |
| `web/src/lib/typegame.ts` | Luật chơi. Thêm danh sách sự kiện `hit`, `kill`, `typo`, `crash` để lớp hình và âm thanh đọc; đổi `x` thành tâm của từ |
| `web/src/lib/gamescene.ts` (mới) | Trạng thái hiệu ứng: đạn, hạt, điểm bay, rung. Hàm thuần, không đụng canvas, test được |
| `web/src/lib/gamedraw.ts` (mới) | Vẽ cảnh lên canvas |
| `web/src/lib/gamesound.ts` (mới) | Phát âm thanh |
| `web/src/pages/Game.tsx` | Nối vòng lặp, canvas, nút âm thanh, kỷ lục |
| `web/src/lib/account.ts` | Xoá kỷ lục khi đăng xuất |

Mỗi khung hình: `tick` luật chơi, lấy sự kiện đưa vào cảnh và âm thanh, cập nhật cảnh, vẽ canvas, cập nhật chữ DOM. Gõ phím chỉ thêm sự kiện, khung hình kế tiếp xử lý.

**Toạ độ:** luật chơi giữ `x`, `y` từ 0 đến 1. Cả hai lớp dùng chung một hàm đổi sang pixel; `y = 1` ứng với mép khiên, không phải đáy khung.

**Chồng chữ:** khi thả từ mới, thử 3 vị trí ngang và chọn chỗ xa các từ gần đỉnh nhất. Nhãn dài được giới hạn trong khung.

## Giới hạn

- Tối đa 200 hạt cùng lúc; độ phân giải canvas tối đa 2x.
- Tạm dừng hoặc rời màn thì dừng hẳn vòng lặp.
- Canvas có `aria-hidden`. Thông báo cho trình đọc màn hình giữ như cũ, thêm "Rơi mất <từ>".
- Không lấy được canvas thì chữ vẫn rơi và chơi được.

## Bổ sung sau bản đầu (chủ dự án duyệt 22/12/2026)

- Trên máy tính, khung chơi cao theo cửa sổ (`100dvh - 10rem`), trang game rộng tối đa 1440 px.
- Khung rộng từ 700 px: hình và chữ phóng to khoảng 1,4 lần.
- Chữ đang gõ có ô nền riêng.
- Từ bị bắn vỡ thành chính các chữ cái của nó, kèm ít tia lửa.
- Màn bắt đầu vẽ sẵn cảnh và hiện kỷ lục của mức đang chọn.

## Kiểm tra

- Test luật chơi: sự kiện phát đúng lúc và đúng một lần; vị trí thả nằm trong khung; test cũ xanh, trừ test vị trí nhãn được sửa theo nghĩa mới của `x`.
- Test cảnh: hiệu ứng hết hạn thì bị xoá, không vượt 200 hạt, giảm chuyển động thì không có hạt và rung.
- Test màn: tắt âm thanh được nhớ; kỷ lục lưu riêng theo kiểu và tốc độ; ván luyện lại không ghi kỷ lục; bảng kết quả hiện sau khi hết mạng.
- Chạy `npm run typecheck`, `npm test`, `npm run build` trong `web/`.
- Xem thật trên trình duyệt: sáng, tối, giảm chuyển động, rộng 360 px và 1280 px; mức Khó không giật thấy được.

## Cập nhật tài liệu

Cùng lúc với code: sửa dòng FR-20 trong `docs/frd.md`; thêm màn A10 "Gõ chữ" vào `docs/screens.md` (hiện chưa có); ghi việc nâng cấp này vào phần ngoại lệ ở mục 5 của `AGENTS.md`.
