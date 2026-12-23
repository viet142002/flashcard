# Flashcard từ vựng

Bôi đen một từ tiếng Anh trên trang web, xem nghĩa tiếng Việt theo câu, lưu thành thẻ và ôn trên web.

- **Web ôn tập:** https://flashcard-web.nqviet.workers.dev
- **Extension (Chrome, Edge):** [tải bản mới nhất](https://github.com/viet142002/flashcard/releases/latest/download/flashcard-extension.zip)

Đây là dự án dùng nội bộ: chỉ email có trong danh sách mới đăng nhập được.

## Cài extension

1. Tải `flashcard-extension.zip` ở link trên và giải nén vào một thư mục cố định.
2. Mở `chrome://extensions` (Edge: `edge://extensions`), bật **Developer mode**.
3. Bấm **Load unpacked** và chọn thư mục vừa giải nén.
4. Bấm icon extension, đăng nhập bằng Google.

Extension không tự cập nhật. Menu của extension báo khi có bản mới: tải lại zip, giải nén đè lên thư mục cũ, rồi bấm nút tải lại trên trang extensions.

## Phát hành bản mới

Đẩy một tag `v*`, GitHub Actions sẽ build và đính file zip vào Releases:

```powershell
git tag v0.1.1
git push origin v0.1.1
```

## Phát triển

Xem [AGENTS.md](AGENTS.md), [docs/frd.md](docs/frd.md), [extension/README.md](extension/README.md) và [api/DEPLOY.md](api/DEPLOY.md).

Nghĩa từ điển lấy từ [english-vietnamese-dictionary (Skypedia)](https://github.com/skypediacode/english-vietnamese-dictionary), giấy phép CC BY-SA 4.0.
