// Shown instead of the router's own English page with a stack trace when a screen fails to draw.
export function Crash() {
  return (
    <main className="crash" role="alert">
      <h1>Có lỗi xảy ra</h1>
      <p>Màn hình này chưa hiện được. Thẻ đã lưu trên thiết bị không bị mất.</p>
      <button className="primary" onClick={() => location.reload()}>Tải lại</button>
    </main>
  );
}
