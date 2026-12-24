import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { State } from '../components/State';
import type { Api, ArticleRow } from '../lib/api';
import { day, readingMinutes, SOURCES, TOPICS } from '../lib/article';

const PAGE = 30;
const KEY = 'readTopic'; // per device
const saved = () => { const t = localStorage.getItem(KEY) ?? ''; return TOPICS.some(([id]) => id === t) ? t : ''; };

export function ReadPage({ api }: { api: Api }) {
  const [topic, setTopic] = useState(saved);
  const [rows, setRows] = useState<ArticleRow[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'offline' | 'error'>('loading');
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true; // a slow answer for the topic just left must not replace this one
    setStatus('loading');
    void api.listArticles(topic || undefined).then((r) => {
      if (!current) return;
      if (!r.ok) { setStatus(r.error === 'offline' ? 'offline' : 'error'); return; }
      setRows(r.data.articles);
      setMore(r.data.articles.length === PAGE);
      setStatus('ready');
    });
    return () => { current = false; };
  }, [api, topic, attempt]);

  function pick(next: string) {
    localStorage.setItem(KEY, next);
    setTopic(next);
  }

  async function loadMore() {
    setBusy(true);
    const { published_at, id } = rows.at(-1)!;
    const r = await api.listArticles(topic || undefined, { published_at, id });
    setBusy(false);
    if (!r.ok) return;
    setMore(r.data.articles.length === PAGE);
    setRows((old) => [...old, ...r.data.articles.filter((a) => !old.some((o) => o.id === a.id))]);
  }

  return (
    <div className="read">
      <h1>Đọc</h1>
      <div className="topics" role="group" aria-label="Chủ đề">
        {[['', 'Tất cả'], ...TOPICS].map(([id, label]) => <button key={id} className="topic" aria-pressed={topic === id} onClick={() => pick(id!)}>{label}</button>)}
      </div>
      <State
        loading={status === 'loading'}
        error={status === 'offline' ? 'Đang mất mạng, chưa tải được bài.' : status === 'error' ? 'Chưa tải được danh sách bài.' : null}
        onRetry={() => setAttempt((n) => n + 1)}
        empty={rows.length === 0}
        emptyView={<p className="muted">Chưa có bài nào. Bài mới về ba lần mỗi ngày.</p>}
      >
        <ul className="articles">
          {rows.map((a) => (
            <li key={a.id}>
              <Link to={`/read/${a.id}`} className="card article-link">
                <strong lang="en">{a.title}</strong>{' '}
                <span className="muted">{[SOURCES[a.source]?.name ?? a.source, day(a.published_at), a.words ? `${readingMinutes(a.words)} phút đọc` : 'tóm tắt'].join(' · ')}</span>
              </Link>
            </li>
          ))}
        </ul>
        {more && <button disabled={busy} onClick={() => void loadMore()}>Tải thêm</button>}
      </State>
    </div>
  );
}
