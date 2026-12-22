import { Link } from 'react-router';

// Only what the code really does today; change it together with the code.
export function Privacy() {
  return (
    <main className="prose">
      <h1>Quyền riêng tư</h1>
      <p>Đây là app dùng nội bộ, chỉ email được mời mới đăng nhập được.</p>
      <h2>Lưu những gì</h2>
      <p>Email và mã tài khoản Google của bạn, bộ thẻ, thẻ (từ, nghĩa, ví dụ, câu chứa từ, link trang nơi bạn lưu từ, tag) và lịch sử ôn. Dữ liệu nằm trên máy chủ Cloudflare và trong trình duyệt bạn dùng.</p>
      <h2>Gửi đi khi nào</h2>
      <p>Extension chỉ gửi từ bạn tra và câu chứa từ đó, và chỉ khi bạn tra. Khi cần nghĩa từ AI, hai thứ này được gửi tới Cloudflare Workers AI; kết quả được lưu tạm để dùng lại cho lần tra giống hệt.</p>
      <h2>Không làm</h2>
      <p>Không bán dữ liệu, không quảng cáo. Extension không chạy trong ô nhập liệu, ô mật khẩu và trang bạn đã tắt.</p>
      <h2>Xoá dữ liệu</h2>
      <p>Đăng xuất sẽ xoá dữ liệu trong trình duyệt này. Nút xoá tài khoản chưa có; muốn xoá dữ liệu trên máy chủ, hãy nhắn người đã mời bạn.</p>
      <p><Link to="/">Quay lại</Link></p>
    </main>
  );
}
