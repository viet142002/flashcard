import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { ArticleBody } from '../components/ArticleBody';
import { LookupPanel } from '../components/LookupPanel';
import { State } from '../components/State';
import type { Api, ArticleFull } from '../lib/api';
import { day, pixelUrl, SOURCES, toNodes } from '../lib/article';
import type { Db } from '../lib/db';
import { hideBroken } from '../lib/image';
import { pickFrom, type Pick } from '../lib/selection';
import { isKnown, parseMeanings, type Store } from '../lib/store';
import { useLive } from '../lib/useLive';

const MAX_STABILITY = 90; // the same cut as GET /words: a word known this well is not pointed out

export function ArticlePage({ api, db, store, speak }: { api: Api; db: Db; store: Store; speak(text: string): void }) {
  const { id = '' } = useParams();
  const [article, setArticle] = useState<ArticleFull | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'gone' | 'offline' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useLayoutEffect(() => { window.scrollTo(0, 0); }, [id]); // the list's scroll position must not carry over

  useEffect(() => {
    let current = true;
    setStatus('loading');
    void api.getArticle(id).then((r) => {
      if (!current) return;
      if (!r.ok) { setStatus(r.error === 'gone' || r.error === 'offline' ? r.error : 'error'); return; }
      setArticle(r.data);
      setStatus('ready');
    });
    return () => { current = false; };
  }, [api, id, attempt]);

  const { data: words } = useLive(async () => {
    const stability = new Map((await db.reviewStates.toArray()).map((s) => [s.card_id, s.stability]));
    const cards = await db.cards.filter((c) => c.deleted_at === null && c.meaning_source !== 'bo-san' && !isKnown(c) && (stability.get(c.id) ?? 0) < MAX_STABILITY).toArray();
    return cards.sort((a, b) => b.updated_at - a.updated_at).map((c) => ({ id: c.id, word: c.word, lemma: c.lemma, meaning: parseMeanings(c.meaning_vi)[0] ?? '' }));
  }, [db]);

  // Read once the selection rests. A click that empties it (inside the panel) keeps what was picked.
  const root = useRef<HTMLDivElement>(null);
  const [pick, setPick] = useState<Pick | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const changed = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const sel = document.getSelection();
        const next = sel && root.current ? pickFrom(sel, root.current) : null;
        if (next) setPick(next);
      }, 300);
    };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPick(null); };
    document.addEventListener('selectionchange', changed);
    document.addEventListener('keydown', key);
    return () => { clearTimeout(timer); document.removeEventListener('selectionchange', changed); document.removeEventListener('keydown', key); };
  }, []);
  useEffect(() => setPick(null), [id]);
  // The panel covers the bottom of a narrow screen and narrows the text on a wide one: bring the picked words back into view.
  useEffect(() => {
    const sel = document.getSelection();
    const box = pick && sel?.rangeCount ? sel.getRangeAt(0).getBoundingClientRect?.() : null;
    if (box && (box.bottom > window.innerHeight * 0.4 || box.top < 0)) window.scrollBy(0, box.top - window.innerHeight * 0.15);
  }, [pick]);

  const nodes = useMemo(() => toNodes(article?.content_html ?? ''), [article]);
  const pixel = useMemo(() => (article?.source === 'conversation' ? pixelUrl(article.content_html) : null), [article]);
  const back = <Link to="/read" className="back">Về danh sách</Link>;

  if (status === 'gone') return <><p>Bài đã bị xoá vì quá cũ.</p>{back}</>;
  const source = article ? SOURCES[article.source] ?? { name: article.source } : null;
  return (
    <State
      loading={status === 'loading'}
      error={status === 'offline' ? 'Đang mất mạng, chưa mở được bài.' : status === 'error' ? 'Chưa mở được bài.' : null}
      onRetry={() => setAttempt((n) => n + 1)}
      emptyView={null}
    >
      {article && source && (
        <article className="article">
          {back}
          <h1 lang="en">{article.title}</h1>
          <p className="muted byline">{[source.name, day(article.published_at), article.author].filter(Boolean).join(' · ')}</p>
          {article.image_url && <img key={article.image_url} className="cover" src={article.image_url} alt="" referrerPolicy="no-referrer" onError={hideBroken} />}
          <div ref={root}>
            <ArticleBody nodes={article.content_html ? nodes : [{ tag: 'p', children: [article.summary] }]} words={words ?? []} speak={speak} />
          </div>
          {!article.content_html && <p><a className="button" href={article.url} target="_blank" rel="noopener noreferrer">Đọc tại nguồn</a></p>}
          {pick && <LookupPanel key={JSON.stringify(pick)} pick={pick} api={api} store={store} url={article.url} speak={speak} onClose={() => setPick(null)} />}
          <footer className="muted">
            Nguồn: {source.name}. <a href={article.url} target="_blank" rel="noopener noreferrer">Bài gốc</a>
            {source.license
              ? <>. Giấy phép <a href={source.license.url} target="_blank" rel="noopener noreferrer">{source.license.name}</a>.</>
              : <>. © {source.name}.</>}
            {article.content_html && ' Đã lược hình ảnh trong bài và nội dung nhúng, xem bản đầy đủ ở bài gốc.'}
          </footer>
          {back}
          {pixel && <img src={pixel} referrerPolicy="no-referrer" alt="" width={1} height={1} />}
        </article>
      )}
    </State>
  );
}
