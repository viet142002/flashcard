# Web flashcard từ vựng

React + TypeScript + Vite. Dữ liệu nằm trong IndexedDB và đồng bộ với API ở `api/`.

## Lệnh

```powershell
npm run dev
```

```powershell
npm test
```

```powershell
npm run build
```

## Cấu hình lần đầu

1. Trong OAuth client Google (loại Web, đã dùng cho extension), thêm vào **Authorized JavaScript origins**: `http://localhost:5173`. *(chủ dự án làm)*
2. Tạo `web/.env.local` (không commit) với hai giá trị công khai:

   ```text
   VITE_API_BASE=https://flashcard-api.nqviet.workers.dev
   VITE_GOOGLE_CLIENT_ID=<Client ID trong api/wrangler.jsonc>
   ```

3. Thêm `http://localhost:5173` vào `vars.ALLOWED_ORIGINS` của `api/wrangler.jsonc`, rồi deploy lại API. *(hỏi chủ dự án trước khi deploy)*
4. Chạy `npm run dev` và mở `http://localhost:5173`.

## Kiểm cổng kế hoạch 2A (làm tay, ghi kết quả)

| # | Việc | Kết quả |
| --- | --- | --- |
| 1 | Đăng nhập Google thành công; email ngoài danh sách bị từ chối | đăng nhập đạt (10/12/2026); chưa thử email ngoài danh sách |
| 2 | Thẻ đã lưu bằng extension xuất hiện sau lần đồng bộ đầu | đạt (10/12/2026) |
| 3 | Sửa nghĩa trên web, thay đổi lên server; lưu thêm bằng extension thì web hiện sau tối đa 60 giây hoặc khi quay lại tab | chưa kiểm |
| 4 | Xoá thẻ rồi hoàn tác trong 5 giây; sau 5 giây không hoàn tác được | chưa kiểm |
| 5 | Tạo bộ, chuyển thẻ, xoá bộ (chọn chuyển thẻ); bộ "Chung" không xoá được | chưa kiểm |
| 6 | Tắt mạng, sửa một thẻ, bật mạng: thay đổi lên server, không trùng | chưa kiểm |
| 7 | Đăng xuất khi còn thay đổi chưa đồng bộ thì hỏi lại; đăng nhập lại không còn dữ liệu cũ | chưa kiểm |
| 8 | Cửa sổ 1200 px có thanh bên, 600 px có thanh dưới; sáng và tối | chưa kiểm |

Chưa làm (kế hoạch 2B): phiên ôn, FSRS, kết quả phiên, deploy web. Trang "Quyền riêng tư" thuộc giai đoạn 5.
