import { Link } from 'react-router';

// Only what the code really does today; change it together with the code.
export function Privacy() {
  return (
    <main className="prose">
      <h1>Quyền riêng tư</h1>
      <p>Đây là app dùng nội bộ, chỉ email được mời mới đăng nhập được.</p>
      <h2>Lưu những gì</h2>
      <p>Email và mã tài khoản Google của bạn, bộ thẻ, thẻ (từ, nghĩa, ví dụ, câu chứa từ, link trang nơi bạn lưu từ, tag), lịch sử ôn, số thẻ mới mỗi ngày, số lượt AI đã dùng và, nếu bạn bật nhắc ôn, địa chỉ nhận thông báo của trình duyệt cùng giờ nhắc. Link trang được bỏ mật khẩu và các tham số giống token trước khi lưu. Dữ liệu nằm trên máy chủ Cloudflare và trong trình duyệt bạn dùng.</p>
      <h2>Gửi đi khi nào</h2>
      <p>Extension chỉ gửi từ bạn tra và câu chứa từ đó, và chỉ khi bạn tra. Khi cần nghĩa từ AI, hai thứ này được gửi tới Cloudflare Workers AI; kết quả được lưu tạm để dùng lại cho lần tra giống hệt.</p>
      <p>Để tô từ đã lưu, extension tải danh sách từ của bạn về máy và so khớp ngay trên trang; nội dung trang không được gửi đi. Trang đang đọc có thể biết từ nào đang được tô trên chính nó, nhưng không thấy nghĩa hay phần còn lại của danh sách. Không muốn thì tắt "Tô từ đã lưu" trong cài đặt extension.</p>
      <h2>Khi đọc bài báo</h2>
      <p>Ảnh bìa được tải thẳng từ máy chủ của nguồn bài, nên máy chủ đó thấy địa chỉ IP của bạn. Bôi đen một từ trong bài thì từ và câu chứa nó được gửi đi để tra, như ở extension. Một câu dài chỉ được gửi để dịch khi bạn bấm "Dịch câu". Bài của The Conversation có một ảnh đếm lượt xem theo yêu cầu của họ: mở bài thì trình duyệt tải ảnh đó và máy chủ của The Conversation thấy địa chỉ IP của bạn.</p>
      <h2>Chia sẻ bộ thẻ</h2>
      <p>Chỉ khi bạn bấm "Chia sẻ": người được mời có link sẽ xem và chép được từ, nghĩa, phiên âm và ví dụ của bộ đó. Câu gốc, link trang, tag và lịch ôn không được chia sẻ. Bạn thu hồi link ở trang "Bộ thẻ và tag"; bản người khác đã chép vẫn còn.</p>
      <h2>Không làm</h2>
      <p>Không bán dữ liệu, không quảng cáo. Extension không chạy trong ô nhập liệu, ô mật khẩu và trang bạn đã tắt.</p>
      <p>Khi mở menu, extension hỏi GitHub mỗi ngày một lần xem có bản mới không; không gửi kèm dữ liệu của bạn.</p>
      <h2>Xoá dữ liệu</h2>
      <p>Đăng xuất sẽ xoá dữ liệu trong trình duyệt này. Nút "Xoá tài khoản" ở Cài đặt xoá toàn bộ dữ liệu của bạn trên máy chủ. Bộ đệm dịch dùng chung (bản dịch của câu từng tra, không gắn với tài khoản nào) vẫn được giữ.</p>
      <p><Link to="/">Quay lại</Link></p>
    </main>
  );
}
