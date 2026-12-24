import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { EXTENSION_URL } from '../config';
import { useServices } from '../services';

const SECTIONS = [['cai-extension', 'Cài extension'], ['luu-tu', 'Lưu từ'], ['doc-bai', 'Đọc bài'], ['on-tap', 'Ôn mỗi ngày'], ['quan-ly-the', 'Thêm và sắp xếp'],
  ['tuy-chinh', 'Chỉnh nhịp học'], ['dien-thoai', 'Điện thoại'], ['gap-loi', 'Trục trặc']] as const;
const SPEAKER = 'M4 10v4h4l5 4V6L8 10H4ZM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11';

// A browser page such as chrome://extensions cannot be opened from a link, only pasted.
function Copy({ text }: { text: string }) {
  const [label, setLabel] = useState('Chép');
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setLabel('Đã chép'); } catch { setLabel('Không chép được'); }
    setTimeout(() => setLabel('Chép'), 2000);
  };
  return <span className="copy"><code>{text}</code><button aria-label={`${label} ${text}`} onClick={() => void copy()}>{label}</button></span>;
}

// Only what the product really does today; change it together with the code (FR-34).
export function Guide() {
  const signedIn = !!useServices().session.get();
  const { section } = useParams();
  const { key } = useLocation();
  const body = useRef<HTMLDivElement>(null);
  const [current, setCurrent] = useState(0);

  // The key changes on every click, so choosing the same section again scrolls back to it.
  useEffect(() => {
    if (section) document.getElementById(section)?.scrollIntoView();
    else window.scrollTo(0, 0);
  }, [section, key]);

  useEffect(() => {
    const mark = () => {
      const tops = [...body.current!.children].map((s) => s.getBoundingClientRect().top);
      const atEnd = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
      setCurrent(atEnd ? tops.length - 1 : Math.max(0, tops.findLastIndex((top) => top < 140)));
    };
    mark();
    window.addEventListener('scroll', mark, { passive: true });
    return () => window.removeEventListener('scroll', mark);
  }, []);

  const toc = useRef<HTMLElement>(null);
  useEffect(() => { // on a phone the list is one sideways row: keep the current name in view
    const link = toc.current!.children[current] as HTMLElement;
    toc.current!.scrollLeft = link.offsetLeft - 16;
  }, [current]);

  return (
    <div className="guide-page">
      <header className="site-head">
        <a className="brand" href="/about/">Flashcard từ vựng</a>
        <nav aria-label="Trang"><a href="/about/">Giới thiệu</a><Link to="/guide" aria-current="page">Hướng dẫn</Link></nav>
        <Link className="button primary" to="/">{signedIn ? 'Về Hôm nay' : 'Đăng nhập'}</Link>
      </header>
      <main className="guide">
        <div className="guide-top"><h1>Hướng dẫn sử dụng</h1><p>Lần đầu dùng thì làm hai mục đầu: cài extension, rồi lưu một từ. Các mục sau đọc khi cần.</p></div>
        <nav ref={toc} className="toc" aria-label="Mục lục">
          {SECTIONS.map(([id, name], i) => <Link key={id} to={`/guide/${id}`} aria-current={i === current ? 'true' : undefined}>{name}</Link>)}
        </nav>
        <div ref={body}>
        <section id="cai-extension"><h2>Cài extension</h2>
          <p>Làm trên máy tính, bằng Chrome hoặc Edge. Extension chưa có trên cửa hàng nên phải nạp bằng tay.</p>
          <ol className="steps">
            <li><a href={EXTENSION_URL}>Tải flashcard-extension.zip</a> và giải nén vào một thư mục cố định. Xoá hay chuyển thư mục này thì extension ngừng chạy.</li>
            <li>Chép địa chỉ dưới đây, dán vào thanh địa chỉ rồi Enter.<br /><Copy text="chrome://extensions" /><Copy text="edge://extensions" /></li>
            <li>Bật <b>Developer mode</b> (Chế độ dành cho nhà phát triển).</li>
            <li>Bấm <b>Load unpacked</b> (Tải tiện ích đã giải nén) và chọn thư mục vừa giải nén.</li>
            <li>Bấm icon extension trên thanh công cụ, chọn <b>Đăng nhập bằng Google</b>.</li>
          </ol>
          <h3>Cập nhật bản mới</h3>
          <p>Extension không tự cập nhật. Khi menu hiện nút “Có bản mới”, tải zip về, giải nén đè lên thư mục cũ, rồi bấm nút tải lại trên trang extensions.</p>
        </section>

        <section id="luu-tu"><h2>Lưu một từ khi đang đọc</h2>
          <ol className="steps">
            <li>Bôi đen từ trên trang, rồi bấm icon hiện cạnh vùng chọn.</li>
            <li>Nghĩa từ điển hiện trước. Nghĩa hợp với câu, có nhãn AI, hiện sau và nằm trên đầu.</li>
            <li>Tích các nghĩa muốn giữ. Bấm bút chì để sửa, hoặc “Tự gõ nghĩa”.</li>
            <li>Bấm <b>Lưu thẻ</b> hoặc <kbd>Enter</kbd>. Lưu nhầm thì bấm Hoàn tác.</li>
          </ol>
          <div className="figure"><div className="pp" role="img" aria-label="Popup từ bank với nghĩa bờ sông đã được tích">
            <div className="pp-head"><b>bank</b><span className="muted">/bæŋk/ · danh từ</span><svg className="icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d={SPEAKER} /></svg></div>
            <p className="pp-quote">They sat on the <b>bank</b> of the river.<br /><span className="muted">Họ ngồi bên bờ sông.</span></p>
            <div><div className="pp-row on"><i></i>bờ sông<b>AI</b></div><div className="pp-row"><i></i>ngân hàng</div><div className="pp-row"><i></i>dãy, hàng</div></div>
            <div className="pp-foot"><span>Đọc báo</span><span className="fake">Lưu thẻ</span></div></div></div>
          <p>Muốn đổi bộ hoặc thêm tag, bấm tên bộ ở góc dưới popup trước khi lưu.</p>
          <h3>Từ đã lưu được gạch chân</h3>
          <p>Lần sau gặp lại từ đã lưu trên trang khác, từ đó được gạch chân. Rê chuột lên để xem nghĩa, nghe, hoặc đánh dấu đã thuộc. Không thích thì tắt “Tô từ đã lưu” trong cài đặt extension.</p>
        </section>

        <section id="doc-bai"><h2>Đọc bài báo</h2>
          <p>Mục "Đọc" có bài tiếng Anh theo chủ đề, lấy về ba lần mỗi ngày. Chọn chủ đề, mở một bài. Cần có mạng.</p>
          <h3>Tra từ ngay trong bài</h3>
          <p>Bôi đen một từ hoặc cụm từ: hộp nghĩa hiện ra, chọn hoặc sửa nghĩa rồi bấm "Lưu thẻ". Muốn AI chọn nghĩa theo câu thì bấm "Hỏi AI". Bôi đen đoạn dài hơn 64 ký tự thì có nút "Dịch câu". Mỗi lần hỏi hoặc dịch tính một lượt AI.</p>
          <p>Từ bạn đã lưu được gạch chân. Nút loa cạnh mỗi đoạn đọc to đoạn đó.</p>
          <p>Bài cũ quá hai tuần sẽ bị xoá, thẻ bạn đã lưu từ bài vẫn còn. Bài thể thao chỉ có tóm tắt, đọc tiếp ở trang nguồn.</p>
        </section>

        <section id="on-tap"><h2>Ôn mỗi ngày</h2>
          <p>Mở web, vào <b>Hôm nay</b>, bấm <b>Bắt đầu ôn</b>. Nhớ nghĩa trong đầu trước, lật thẻ, rồi chấm thật với mình:</p>
          <dl className="pairs rates">
            <div><dt><span className="r1">Quên</span></dt><dd>Không nhớ ra, hoặc nhớ sai nghĩa.</dd></div>
            <div><dt><span className="r2">Khó</span></dt><dd>Nhớ ra nhưng phải nghĩ lâu.</dd></div>
            <div><dt><span className="r3">Được</span></dt><dd>Nhớ đúng. Phần lớn thẻ nên bấm nút này.</dd></div>
            <div><dt><span className="r4">Dễ</span></dt><dd>Nhớ ngay, không cần nghĩ.</dd></div>
          </dl>
          <p>Mỗi nút ghi sau bao lâu thẻ quay lại. Bấm nhầm thì có “Hoàn tác lần chấm”. Thoát giữa chừng vẫn giữ kết quả đã chấm.</p>
          <h3>Phím tắt trên máy tính</h3>
          <dl className="pairs">
            <div><dt><kbd>Space</kbd></dt><dd>Lật thẻ</dd></div>
            <div><dt><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd></dt><dd>Quên, Khó, Được, Dễ</dd></div>
            <div><dt><kbd>R</kbd></dt><dd>Nghe lại</dd></div>
            <div><dt><kbd>Z</kbd></dt><dd>Hoàn tác lần chấm gần nhất</dd></div>
          </dl>
          <h3>Gõ từ, Trắc nghiệm và Nghe</h3>
          <p>Ba cách này tự chấm: đúng tính là Được, sai tính là Quên. Hết thẻ đến hạn vẫn luyện tiếp được, khi đó lịch không đổi. Trắc nghiệm cần ít nhất 4 thẻ có nghĩa khác nhau.</p>
        </section>

        <section id="quan-ly-the"><h2>Thêm và sắp xếp thẻ</h2>
          <h3>Chưa có thẻ nào</h3>
          <p>Vào <b>Thẻ</b>, mở nút ⋮, chọn <b>Nhập và xuất</b>, bấm <b>Thêm bộ từ thông dụng</b>. Bộ này có khoảng 750 từ hay gặp; từ bạn tự lưu vẫn được học trước.</p>
          <h3>Nhập từ Quizlet, Anki hoặc bảng tính</h3>
          <p>Cũng ở <b>Nhập và xuất</b>: chọn file CSV, TSV hoặc dán chữ, ghép cột, xem trước rồi nhập. Mỗi lần tối đa 1.000 dòng. Xuất ra được CSV, hoặc TSV để đưa vào Anki.</p>
          <h3>Bộ thẻ, tag và chia sẻ</h3>
          <p>Trong <b>Bộ thẻ và tag</b>, nút ⋮ của mỗi bộ có đổi tên, chia sẻ và xoá. Người nhận link phải có email được mời; họ nhận một bản chép riêng, không có câu bạn đã đọc và lịch ôn của bạn.</p>
          <h3>Từ đã nhớ chắc</h3>
          <p>Mở thẻ, bấm <b>Đánh dấu đã thuộc</b> để thẻ không vào lịch ôn nữa. Bấm <b>Học lại</b> khi muốn ôn tiếp.</p>
        </section>

        <section id="tuy-chinh"><h2>Chỉnh nhịp học</h2>
          <p>Trong <b>Cài đặt</b> trên web:</p>
          <dl className="pairs">
            <div><dt>Thẻ mới mỗi ngày</dt><dd>Mặc định 20, chọn từ 0 đến 100. Thấy nhiều thẻ dồn lại thì giảm số này trước.</dd></div>
            <div><dt>Mức nhớ mục tiêu</dt><dd>85%, 90% hoặc 95%. Cao hơn thì nhớ chắc hơn nhưng phải ôn nhiều hơn.</dd></div>
            <div><dt>Nhắc hằng ngày</dt><dd>Chọn giờ nhận thông báo. Hôm nào hết thẻ thì không nhắc.</dd></div>
            <div><dt>Giọng đọc</dt><dd>Giọng Anh hoặc Mỹ, và tốc độ đọc.</dd></div>
          </dl>
          <p>Mức nhớ, nhắc ôn và giọng đọc lưu riêng trên từng máy.</p>
        </section>

        <section id="dien-thoai"><h2>Ôn trên điện thoại</h2>
          <p>Extension chỉ dùng trên máy tính, còn ôn thì điện thoại làm được hết. Mở web này trên điện thoại, đăng nhập cùng tài khoản, rồi thêm vào màn hình chính:</p>
          <dl className="pairs">
            <div><dt>iPhone (Safari)</dt><dd>Nút Chia sẻ, chọn Thêm vào MH chính.</dd></div>
            <div><dt>Android (Chrome)</dt><dd>Nút ⋮, chọn Thêm vào màn hình chính.</dd></div>
          </dl>
          <p className="note">Mất mạng vẫn ôn được sau khi đã mở web một lần. Có mạng lại, mở web lên thì kết quả tự đồng bộ.</p>
        </section>

        <section id="gap-loi" className="faq"><h2>Khi gặp trục trặc</h2>
          <details open><summary>Bôi đen mà không thấy icon</summary><p>Tải lại trang nếu vừa cài extension. Kiểm tra “Bật trên trang này” trong menu extension. Extension không chạy trong ô nhập liệu, ô mật khẩu và các trang riêng của trình duyệt.</p></details>
          <details><summary>Báo “Email này chưa được mời hoặc đăng nhập thất bại”</summary><p>Nhờ người quản trị mời đúng email Google bạn đang dùng, rồi đăng nhập lại.</p></details>
          <details><summary>Báo “Hết lượt AI hôm nay”</summary><p>Vẫn tra và lưu được bằng nghĩa từ điển. Lượt AI có lại lúc 7 giờ sáng, giờ Việt Nam.</p></details>
          <details><summary>Lưu từ rồi mà web chưa thấy</summary><p>Kiểm tra hai bên đăng nhập cùng một email, rồi vào Cài đặt và bấm nút đồng bộ.</p></details>
          <details><summary>Không nghe được phát âm</summary><p>App dùng giọng có sẵn trên máy. Vào Cài đặt, chọn một giọng tiếng Anh khác rồi bấm Nghe thử.</p></details>
        </section>
        </div>
      </main>
      <footer className="site-foot"><p>Từ điển: Skypedia, CC BY-SA 4.0.</p><a href="/about/">Giới thiệu</a><Link to="/privacy">Quyền riêng tư</Link></footer>
    </div>
  );
}
