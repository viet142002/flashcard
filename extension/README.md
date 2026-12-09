# Extension flashcard từ vựng (Chrome và Edge)

Bôi đen một từ trên trang web, xem nghĩa theo câu, bấm một lần để lưu thẻ.

## Lệnh

```powershell
npm test
npm run typecheck
npm run build
```

`npm run build` cần `config.json` (đã điền) và `key.pub`. Kết quả nằm trong `dist/`.

## Nạp thử lần đầu

1. Tạo khoá ký để ID extension cố định (làm một lần, giữ `key.pem` ngoài git):

   ```powershell
   node scripts/make-key.mjs
   node scripts/extension-id.mjs
   ```

   Lệnh thứ hai in ID extension. Đổi khoá thì ID đổi và phải khai báo lại với Google.
2. Trong Google Cloud, vào OAuth client kiểu Web (đã tạo theo `api/DEPLOY.md`), thêm vào **Authorized redirect URIs**:
   `https://<ID>.chromiumapp.org/`
3. Điền `config.json`: `apiBase` (địa chỉ Worker, không có dấu `/` cuối), `googleClientId`, `webUrl` (để trống đến giai đoạn 2).
4. Build rồi nạp:

   ```powershell
   npm run build
   ```

   Chrome: `chrome://extensions` → bật Developer mode → Load unpacked → chọn thư mục `dist`.
   Edge: `edge://extensions` → Developer mode → Load unpacked → chọn thư mục `dist`.
5. ID hiển thị trên trang extensions phải trùng ID ở bước 1. Không trùng thì đăng nhập sẽ lỗi `redirect_uri_mismatch`.
6. Sửa code thì build lại và bấm nút tải lại trên trang extensions.

## Kiểm cổng giai đoạn 1 (làm tay, ghi kết quả)

Cần API đã deploy và email của bạn nằm trong `ALLOWED_EMAILS`.

| # | Việc | Kết quả |
| --- | --- | --- |
| 1 | Đăng nhập bằng email trong danh sách thành công; email ngoài danh sách bị từ chối với thông báo rõ | chưa kiểm |
| 2 | Trên ba trang khác loại (trang tin, Wikipedia, trang nội dung nạp động): bôi đen một từ, bấm icon, thấy nghĩa từ điển rồi nghĩa AI, tích nghĩa, Lưu → "Đã lưu" | chưa kiểm |
| 3 | `GET /sync/pull?since=0` bằng token thật trả thẻ vừa lưu; Hoàn tác làm thẻ có `deleted_at` | chưa kiểm |
| 4 | Kiểu Tự động: giữ vùng chọn 500 ms thì mở popup; kéo chọn tiếp thì không mở | chưa kiểm |
| 5 | Bôi đen trong ô tìm kiếm của trang: không icon, không popup | chưa kiểm |
| 6 | Tắt mạng rồi Lưu: báo lỗi; bật mạng, bấm Lưu lại: lưu được, chỉ một thẻ | chưa kiểm |
| 7 | Popup có khung chờ dưới 300 ms sau khi bấm icon (đo trong console) | chưa kiểm |
| 8 | Cả 7 dòng trên chạy được ở cả Chrome và Edge | chưa kiểm |

Chưa làm (ghi nợ): cảnh báo trùng (FR-07), endpoint `GET /decks` riêng, kiểm `nonce` ở API.
