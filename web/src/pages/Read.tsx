import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { State } from '../components/State';
import type { Api, ArticleRow } from '../lib/api';
import { day, readingMinutes, SOURCES, TOPICS } from '../lib/article';
import { hideBroken } from '../lib/image';

const PAGE = 30;
const KEY = 'readTopic'; // per device
const saved = () => { const t = localStorage.getItem(KEY) ?? ''; return TOPICS.some(([id]) => id === t) ? t : ''; };

const FRESH_MS = 10 * 60_000; // new articles come three times a day
// What was on screen when an article was opened, so coming back lands on the same place.
const kept = new WeakMap<Api, { topic: string; rows: ArticleRow[]; more: boolean; at: number; y: number }>();

export function ReadPage({ api }: { api: Api }) {
  const [topic, setTopic] = useState(saved);
  const [back] = useState(() => { const k = kept.get(api); return k && k.topic === saved() && Date.now() - k.at < FRESH_MS ? k : null; });
  const restored = useRef(back);
  const fetchedAt = useRef(back?.at ?? 0);
  const [rows, setRows] = useState<ArticleRow[]>(back?.rows ?? []);
  const [status, setStatus] = useState<'loading' | 'ready' | 'offline' | 'error'>(back ? 'ready' : 'loading');
  const [more, setMore] = useState(back?.more ?? false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useLayoutEffect(() => { if (back) window.scrollTo(0, back.y); }, [back]);

  useEffect(() => {
    if (restored.current?.topic === topic && !attempt) return;
    restored.current = null;
    let current = true; // a slow answer for the topic just left must not replace this one
    setStatus('loading');
    void api.listArticles(topic || undefined).then((r) => {
      if (!current) return;
      if (!r.ok) { setStatus(r.error === 'offline' ? 'offline' : 'error'); return; }
      fetchedAt.current = Date.now();
      setRows(r.data.articles);
      setMore(r.data.articles.length === PAGE);
      setStatus('ready');
    });
    return () => { current = false; };
  }, [api, topic, attempt]);

  const keep = () => kept.set(api, { topic, rows, more, at: fetchedAt.current, y: window.scrollY });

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
              <Link to={`/read/${a.id}`} className="card article-link" onClick={keep}>
                {a.image_url && <img key={a.image_url} src={a.image_url} alt="" loading="lazy" referrerPolicy="no-referrer" onError={hideBroken} />}
                <span className="article-text">
                  <strong lang="en">{a.title}</strong>{' '}
                  <span className="muted">{[SOURCES[a.source]?.name ?? a.source, day(a.published_at), a.words ? `${readingMinutes(a.words)} phút đọc` : 'tóm tắt'].join(' · ')}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {more && <button disabled={busy} onClick={() => void loadMore()}>Tải thêm</button>}
      </State>
    </div>
  );
}
