import { HashRouter, Link, Route, Routes } from 'react-router';

const Placeholder = ({ title }: { title: string }) => <main><h1>{title}</h1></main>;

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<Placeholder title="Đăng nhập" />} />
      <Route path="/" element={<Placeholder title="Hôm nay" />} />
      <Route path="/cards" element={<Placeholder title="Thẻ" />} />
      <Route path="/cards/:id" element={<Placeholder title="Chi tiết thẻ" />} />
      <Route path="/decks" element={<Placeholder title="Bộ thẻ và tag" />} />
      <Route path="/settings" element={<Placeholder title="Cài đặt" />} />
      <Route path="*" element={<main><h1>Không tìm thấy</h1><Link to="/">Hôm nay</Link></main>} />
    </Routes>
  );
}

export default function App() {
  return <HashRouter><AppRoutes /></HashRouter>;
}
