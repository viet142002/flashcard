// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { ArticleFull, ArticleRow } from '../src/lib/api';
import { ArticlePage } from '../src/pages/Article';
import { ReadPage } from '../src/pages/Read';
import { makeServices, renderAt } from './helpers';

afterEach(cleanup);
beforeEach(() => localStorage.clear());

const row = (over: Partial<ArticleRow> = {}): ArticleRow => ({
  id: 'a1', url: 'https://theconversation.com/a', source: 'conversation', topic: 'tech', title: 'Big news', author: 'Ann', summary: 'Sum', words: 450, published_at: Date.UTC(2026, 11, 23), image_url: '', ...over,
});
const full = (over: Partial<ArticleFull> = {}): ArticleFull => ({ ...row(), content_html: '<p>We sat on the bank.</p><p>Second.</p>', ...over });

function setup(path: string, o: { list?: unknown; article?: unknown } = {}) {
  const s = makeServices();
  const listArticles = vi.fn(async () => o.list ?? { ok: true, data: { articles: [row()] } });
  const getArticle = vi.fn(async () => o.article ?? { ok: true, data: full() });
  Object.assign(s.api, { listArticles, getArticle });
  const speak = vi.fn();
  renderAt(<Routes><Route path="/read" element={<ReadPage api={s.api} />} /><Route path="/read/:id" element={<ArticlePage api={s.api} db={s.db} store={s.store} speak={speak} />} /></Routes>, s.services, path);
  return { ...s, listArticles, getArticle, speak };
}

test('danh sách: đang tải rồi hiện bài với nguồn, ngày, số phút', async () => {
  setup('/read');
  expect(screen.getByRole('status')).toHaveTextContent('Đang tải');
  const link = await screen.findByRole('link', { name: /Big news/ });
  expect(link).toHaveAttribute('href', '/read/a1');
  expect(link).toHaveTextContent('The Conversation');
  expect(link).toHaveTextContent('23/12/2026');
  expect(link).toHaveTextContent('3 phút đọc');
});

test('danh sách: trống và lỗi (thử lại được)', async () => {
  setup('/read', { list: { ok: true, data: { articles: [] } } });
  expect(await screen.findByText(/Chưa có bài/)).toBeInTheDocument();
  cleanup();
  const s = setup('/read', { list: { ok: false, error: 'offline' } });
  expect(await screen.findByRole('alert')).toHaveTextContent('mất mạng');
  fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
  await waitFor(() => expect(s.listArticles).toHaveBeenCalledTimes(2));
});

test('lọc chủ đề được nhớ; "Tải thêm" lấy bài cũ hơn bài cuối', async () => {
  const many = Array.from({ length: 30 }, (_, i) => row({ id: `a${i}`, title: `T${i}`, published_at: 1000 - i }));
  const s = setup('/read', { list: { ok: true, data: { articles: many } } });
  await screen.findByRole('link', { name: /T0 / });
  fireEvent.click(screen.getByRole('button', { name: 'Tải thêm' }));
  await waitFor(() => expect(s.listArticles).toHaveBeenLastCalledWith(undefined, { published_at: 971, id: 'a29' }));
  fireEvent.click(screen.getByRole('button', { name: 'Sức khoẻ' }));
  await waitFor(() => expect(s.listArticles).toHaveBeenLastCalledWith('health'));
  expect(localStorage.getItem('readTopic')).toBe('health');
});

test('trang bài: tác giả, nguồn, link gốc, giấy phép; đọc to từng đoạn', async () => {
  const s = setup('/read/a1');
  expect(await screen.findByRole('heading', { name: 'Big news' })).toBeInTheDocument();
  expect(screen.getByText(/Ann/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Bài gốc' })).toHaveAttribute('href', 'https://theconversation.com/a');
  expect(screen.getByRole('link', { name: 'CC BY-ND 4.0' })).toHaveAttribute('href', 'https://creativecommons.org/licenses/by-nd/4.0/');
  expect(document.querySelector('[data-flashcard-reader]')).toHaveTextContent('We sat on the bank.');
  expect(screen.getByText(/Đã lược hình ảnh trong bài và nội dung nhúng/)).toBeInTheDocument();
  fireEvent.click(screen.getAllByRole('button', { name: 'Đọc to đoạn này' })[1]!);
  expect(s.speak).toHaveBeenCalledWith('Second.');
});

test('từ đã lưu được gạch chân; từ đã thuộc và bộ có sẵn thì không', async () => {
  const s = makeServices();
  const card = { deck_id: 'd', meaning_vi: '["x"]', ipa: '', example: '', source_sentence: '', source_url: '', meaning_source: 'manual', tags: '', updated_at: 1, deleted_at: null, seq: 0 };
  await s.db.cards.bulkPut([{ ...card, id: 'c1', word: 'bank', lemma: 'bank' }, { ...card, id: 'c2', word: 'sat', lemma: 'sit', tags: 'đã thuộc' }, { ...card, id: 'c3', word: 'we', lemma: 'we', meaning_source: 'bo-san' }]);
  Object.assign(s.api, { getArticle: vi.fn(async () => ({ ok: true, data: full() })) });
  renderAt(<Routes><Route path="/read/:id" element={<ArticlePage api={s.api} db={s.db} store={s.store} speak={() => {}} />} /></Routes>, s.services, '/read/a1');
  await waitFor(() => expect([...document.querySelectorAll('mark')].map((m) => m.textContent)).toEqual(['bank']));
});

test('bài chỉ có tóm tắt: hiện tóm tắt và "Đọc tại nguồn"', async () => {
  setup('/read/a1', { article: { ok: true, data: full({ source: 'espn', content_html: '', words: 0 }) } });
  expect(await screen.findByRole('link', { name: 'Đọc tại nguồn' })).toBeInTheDocument();
  expect(screen.getByText('Sum')).toBeInTheDocument();
});

test('ảnh bìa hiện ở bài, không gửi referrer', async () => {
  setup('/read/a1', { article: { ok: true, data: full({ image_url: 'https://x.io/a.jpg' }) } });
  await screen.findByRole('heading', { name: 'Big news' });
  const img = document.querySelector('.article .cover')!;
  expect(img).toHaveAttribute('src', 'https://x.io/a.jpg');
  expect(img).toHaveAttribute('referrerpolicy', 'no-referrer');
});

test('bài đã bị xoá', async () => {
  setup('/read/a1', { article: { ok: false, error: 'gone' } });
  expect(await screen.findByText(/Bài đã bị xoá/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Về danh sách' })).toHaveAttribute('href', '/read');
});

test('chú thích ảnh tách khỏi bài, không có nút loa; nút loa nằm cuối đoạn', async () => {
  setup('/read/a1', { article: { ok: true, data: full({ content_html: '<figure><figcaption>A crater.</figcaption></figure><p>Body.</p>' }) } });
  await screen.findByRole('heading', { name: 'Big news' });
  expect(document.querySelector('.article-body .caption')).toHaveTextContent('A crater.');
  const buttons = screen.getAllByRole('button', { name: 'Đọc to đoạn này' });
  expect(buttons).toHaveLength(1);
  expect(buttons[0]!.closest('p')).toHaveTextContent('Body.');
});

test('mở bài thì cuộn lên đầu; quay lại danh sách giữ bài đã tải và vị trí', async () => {
  const many = Array.from({ length: 30 }, (_, i) => row({ id: `a${i}`, title: `T${i}`, published_at: 1000 - i }));
  const s = setup('/read', { list: { ok: true, data: { articles: many } } });
  const scroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
  vi.spyOn(window, 'scrollY', 'get').mockReturnValue(700);
  fireEvent.click(await screen.findByRole('link', { name: /T3 / }));
  await screen.findByRole('heading', { name: 'Big news' });
  expect(scroll).toHaveBeenLastCalledWith(0, 0);
  fireEvent.click(screen.getAllByRole('link', { name: 'Về danh sách' }).at(-1)!);
  expect(screen.getByRole('link', { name: /T3 / })).toBeInTheDocument(); // at once, no loading
  expect(s.listArticles).toHaveBeenCalledTimes(1);
  expect(scroll).toHaveBeenLastCalledWith(0, 700);
  vi.restoreAllMocks();
});

test('ảnh hỏng thì ẩn, ở danh sách và trong bài', async () => {
  const image_url = 'https://x.io/dead.jpg';
  setup('/read', { list: { ok: true, data: { articles: [row({ image_url })] } } });
  await screen.findByText('Big news');
  const thumb = document.querySelector<HTMLImageElement>('.article-link img')!;
  fireEvent.error(thumb);
  expect(thumb.hidden).toBe(true);
  cleanup();
  setup('/read/a1', { article: { ok: true, data: full({ image_url }) } });
  await screen.findByRole('heading', { name: 'Big news' });
  const cover = document.querySelector<HTMLImageElement>('.article .cover')!;
  fireEvent.error(cover);
  expect(cover.hidden).toBe(true);
});

test('về danh sách ở cả đầu và cuối bài; nguồn, ngày, tác giả chung một dòng', async () => {
  setup('/read/a1');
  await screen.findByRole('heading', { name: 'Big news' });
  expect(screen.getAllByRole('link', { name: 'Về danh sách' })).toHaveLength(2);
  expect(document.querySelector('.article .byline')).toHaveTextContent('The Conversation · 23/12/2026 · Ann');
});
