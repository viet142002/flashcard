import { Link } from 'react-router';
import type { Stats as Data } from '../lib/stats';

const WEEKDAY = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];
const date = (at: number) => new Date(at).toLocaleDateString('vi-VN');

export function Stats({ data }: { data: Data }) {
  const busiest = Math.max(1, ...data.days.map((d) => d.count));
  const most = Math.max(1, ...data.forecast.map((d) => d.count));
  const total = data.days.reduce((n, d) => n + d.count, 0);
  return (
    <section className="stats-grid" aria-label="Thống kê">
      <div className="card">
        <h2>Tỉ lệ nhớ 30 ngày</h2>
        {data.retention
          ? <><p className="hero-number">{data.retention.percent}%</p><p className="muted">trên {data.retention.reviews} lượt ôn lại</p></>
          : <p className="muted">Chưa đủ dữ liệu, cần ôn lại thẻ đã học.</p>}
      </div>
      <div className="card">
        <h2>7 ngày tới</h2>
        <ul className="forecast">
          {data.forecast.map((d, i) => (
            <li key={d.at} title={`${date(d.at)}: ${d.count} thẻ`}>
              <span>{d.count}</span>
              <i style={{ height: `${(d.count / most) * 100}%` }} />
              <small>{i === 0 ? 'Nay' : WEEKDAY[new Date(d.at).getDay()]}</small>
            </li>
          ))}
        </ul>
      </div>
      <div className="card">
        <h2>Lịch ôn</h2>
        <div className="heatmap" role="img" aria-label={`Đã ôn ${total} lượt trong 12 tuần qua`}>
          {data.days.map((d) => <i key={d.at} data-level={d.count ? Math.ceil((d.count / busiest) * 4) : 0} title={`${date(d.at)}: ${d.count} lượt`} />)}
        </div>
      </div>
      <div className="card">
        <h2>Từ hay quên</h2>
        {data.leeches.length === 0 ? <p className="muted">Chưa quên từ nào.</p> : (
          <ul className="leeches">
            {data.leeches.map((c) => <li key={c.id}><Link className="en" to={`/cards/${c.id}`}>{c.word}</Link><span className="muted">Quên {c.lapses} lần</span></li>)}
          </ul>
        )}
      </div>
    </section>
  );
}
