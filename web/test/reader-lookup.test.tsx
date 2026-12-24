// @vitest-environment happy-dom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { pickFrom } from '../src/lib/selection';
import { ArticlePage } from '../src/pages/Article';
import { clock, makeServices, renderAt, seedDeck } from './helpers';

afterEach(() => { cleanup(); document.getSelection()?.removeAllRanges(); });

function select(start: globalThis.Node, from: number, to: number, end = start) {
  const range = document.createRange();
  range.setStart(start, from);
  range.setEnd(end, to);
  const sel = document.getSelection()!;
  sel.removeAllRanges();
  sel.addRange(range);
  document.dispatchEvent(new Event('selectionchange'));
  return sel;
}

describe('pickFrom', () => {
  const setup = (html: string) => { document.body.innerHTML = `<div id="root">${html}</div><p id="out">outside words</p>`; return document.getElementById('root')!; };
  const textIn = (selector: string) => document.querySelector(selector)!.firstChild!;

  test('từ: kèm câu chứa nó', () => {
    const root = setup('<p>We sat. The bank is wide. Yes.</p>');
    expect(pickFrom(select(textIn('#root p'), 12, 16), root)).toEqual({ kind: 'word', text: 'bank', sentence: 'The bank is wide.' });
  });
  test('65 đến 600 ký tự là câu; dài hơn hoặc hai đoạn là quá dài', () => {
    const root = setup(`<p>${'word '.repeat(200)}</p><p>second</p>`);
    expect(pickFrom(select(textIn('#root p'), 0, 100), root)).toMatchObject({ kind: 'sentence' });
    expect(pickFrom(select(textIn('#root p'), 0, 700), root)).toEqual({ kind: 'tooLong' });
    expect(pickFrom(select(textIn('#root p'), 0, 3, textIn('#root p + p')), root)).toEqual({ kind: 'tooLong' });
  });
  test('bấm ba lần (vùng chọn kết thúc ở đầu khối sau) vẫn là một đoạn', () => {
    const root = setup('<div><p>We sat on the bank.</p><button></button></div><p>next</p>');
    const next = textIn('#root > p');
    expect(pickFrom(select(textIn('#root div p'), 0, 0, next), root)).toEqual({ kind: 'word', text: 'We sat on the bank.', sentence: 'We sat on the bank.' });
  });
  test('xuống dòng trong mã nguồn coi như dấu cách; chữ có dấu thì cho dịch', () => {
    const root = setup('<p>ice\ncream and Beyoncé</p>');
    expect(pickFrom(select(textIn('#root p'), 0, 9), root)).toMatchObject({ kind: 'word', text: 'ice cream' });
    expect(pickFrom(select(textIn('#root p'), 14, 21), root)).toEqual({ kind: 'sentence', text: 'Beyoncé' });
  });
  test('ngoài bài, rỗng hoặc không có chữ → null', () => {
    const root = setup('<p>a 123 b</p>');
    expect(pickFrom(select(textIn('#out'), 0, 7), root)).toBeNull();
    expect(pickFrom(select(textIn('#root p'), 1, 2), root)).toBeNull();
    expect(pickFrom(select(textIn('#root p'), 2, 5), root)).toBeNull();
  });
});

describe('tra trong bài', () => {
  const article = { id: 'a1', url: 'https://theconversation.com/a?utm=1', source: 'conversation', topic: 'tech', title: 'T', author: '', summary: '', words: 5, published_at: 0,
    content_html: '<p>We sat on the bank.</p>' };
  const lookup = { lemma: 'bank', found: true, ipa: '/bæŋk/', ai: null, entries: [{ pos: 'n', ipa: '/bæŋk/', meanings: ['ngân hàng', 'bờ sông'], examples: ['On the bank.'] }] };
  const ai = { index: 1, meaning_vi: 'bờ sông', note: '', sentence_vi: 'Chúng tôi ngồi trên bờ.', remaining: 49 };

  async function open(o: { lookup?: unknown; ai?: unknown } = {}) {
    const s = makeServices();
    await seedDeck(s.db);
    let answerAi!: (v: unknown) => void;
    const lookupAi = vi.fn(() => (o.ai === undefined ? new Promise((r) => { answerAi = r; }) : Promise.resolve(o.ai)));
    const translate = vi.fn(async () => ({ ok: true, data: { sentence_vi: 'Bản dịch.', remaining: 48 } }));
    const lookupFn = vi.fn(async () => o.lookup ?? { ok: true, data: lookup });
    Object.assign(s.api, { getArticle: vi.fn(async () => ({ ok: true, data: article })), lookup: lookupFn, lookupAi, translate });
    renderAt(<Routes><Route path="/read/:id" element={<ArticlePage api={s.api} db={s.db} store={s.store} speak={() => {}} />} /></Routes>, s.services, '/read/a1');
    await screen.findByRole('heading', { name: 'T' });
    const text = document.querySelector('.article-body p span')!.firstChild!;
    return { ...s, text, lookupFn, lookupAi, translate, answerAi: (v: unknown) => answerAi(v) };
  }
  const meaning = () => screen.getByRole('textbox', { name: 'Nghĩa' }) as HTMLTextAreaElement;
  const cards = (s: { db: { cards: { toArray(): Promise<unknown[]> } } }) => s.db.cards.toArray() as Promise<Record<string, unknown>[]>;

  test('nghĩa từ điển hiện trước, AI thay gợi ý; lưu đủ câu, bản dịch, link', async () => {
    const s = await open();
    select(s.text, 14, 18);
    await waitFor(() => expect(meaning().value).toBe('ngân hàng'));
    expect(s.lookupFn).toHaveBeenCalledWith('bank', 'We sat on the bank.');
    expect(s.lookupAi).not.toHaveBeenCalled(); // no AI turn is spent by selecting alone
    fireEvent.click(screen.getByRole('button', { name: 'Hỏi AI' }));
    s.answerAi({ ok: true, data: ai });
    await waitFor(() => expect(meaning().value).toBe('bờ sông'));
    clock.now = 5_000_000;
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thẻ' }));
    await waitFor(async () => expect(await cards(s)).toHaveLength(1));
    expect((await cards(s))[0]).toMatchObject({ word: 'bank', lemma: 'bank', meaning_vi: '["bờ sông"]', ipa: '/bæŋk/', example: 'On the bank.', deck_id: 'deck-chung',
      source_sentence: 'We sat on the bank.', sentence_vi: 'Chúng tôi ngồi trên bờ.', source_url: 'https://theconversation.com/a?utm=1', meaning_source: 'ai' });
  });

  test('AI về sau không đổi nghĩa người dùng đã bấm', async () => {
    const s = await open();
    select(s.text, 14, 18);
    fireEvent.click(await screen.findByRole('button', { name: 'Hỏi AI' }));
    fireEvent.click(await screen.findByRole('button', { name: 'ngân hàng' }));
    s.answerAi({ ok: true, data: ai });
    await screen.findByText('Chúng tôi ngồi trên bờ.');
    expect(meaning().value).toBe('ngân hàng');
  });

  test('AI về sau khi đã bấm Lưu không đổi nghĩa; bấm đúp chỉ một thẻ', async () => {
    const s = await open();
    select(s.text, 14, 18);
    fireEvent.click(await screen.findByRole('button', { name: 'Hỏi AI' }));
    await waitFor(() => expect(meaning().value).toBe('ngân hàng'));
    const save = screen.getByRole('button', { name: 'Lưu thẻ' });
    fireEvent.click(save);
    fireEvent.click(save);
    s.answerAi({ ok: true, data: ai });
    await screen.findByText('Đã lưu.');
    await screen.findByText('Chúng tôi ngồi trên bờ.');
    expect(meaning().value).toBe('ngân hàng');
    expect(await cards(s)).toHaveLength(1);
  });

  test('tra lỗi và hết lượt AI vẫn tự gõ và lưu được', async () => {
    const s = await open({ lookup: { ok: false, error: 'offline' }, ai: { ok: false, error: 'limit' } });
    select(s.text, 14, 18);
    fireEvent.click(await screen.findByRole('button', { name: 'Hỏi AI' }));
    await screen.findByText('Đã hết lượt AI hôm nay.');
    fireEvent.change(screen.getByRole('textbox', { name: 'Nghĩa' }), { target: { value: 'bờ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thẻ' }));
    await waitFor(async () => expect(await cards(s)).toHaveLength(1));
    expect((await cards(s))[0]).toMatchObject({ meaning_vi: '["bờ"]', meaning_source: 'manual' });
  });

  test('từ đã có thẻ: thêm nghĩa vào thẻ cũ', async () => {
    const s = await open({ ai: { ok: true, data: ai } });
    await s.store.createCard({ deckId: 'deck-chung', word: 'bank', meanings: ['ngân hàng'], ipa: '', example: '' });
    // The saved word is underlined by now, so the selection is made on the mark.
    const mark = await waitFor(() => document.querySelector('.article-body mark')!.firstChild!);
    select(mark, 0, 4);
    fireEvent.click(await screen.findByRole('button', { name: 'Hỏi AI' }));
    await waitFor(() => expect(meaning().value).toBe('bờ sông'));
    fireEvent.click(screen.getByRole('button', { name: 'Lưu thẻ' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Thêm vào thẻ cũ' }));
    await waitFor(async () => expect((await cards(s))[0]!.meaning_vi).toBe('["ngân hàng","bờ sông"]'));
    expect(await cards(s)).toHaveLength(1);
  });

  test('câu: chỉ gọi AI khi bấm "Dịch câu"; Esc đóng hộp', async () => {
    const s = await open();
    (s.text as Text).textContent = 'This sentence is long enough to be treated as a sentence, not as a single word.';
    select(s.text, 0, (s.text as Text).length);
    const button = await screen.findByRole('button', { name: 'Dịch câu' });
    expect([s.translate.mock.calls.length, s.lookupFn.mock.calls.length]).toEqual([0, 0]);
    fireEvent.click(button);
    await screen.findByText('Bản dịch.');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByText('Bản dịch.')).toBeNull();
  });
});
