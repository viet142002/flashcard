import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { MAX_BYTES } from '../src/lib/transfer';
import { Cards } from '../src/pages/Cards';
import { ImportPage } from '../src/pages/Import';
import type { Card } from '../src/types';
import { makeServices, renderAt, seedDeck } from './helpers';

let ctx: ReturnType<typeof makeServices>;
const download = vi.fn();
const show = () => renderAt(<ImportPage store={ctx.store} download={download} />, ctx.services);
const paste = async (text: string) => fireEvent.change(await screen.findByLabelText('Hoặc dán vào đây'), { target: { value: text } });
const upload = async (content: BlobPart) => userEvent.upload(await screen.findByLabelText('Chọn file'), new File([content], 'a.txt', { type: 'text/plain' }));
const importButton = () => screen.getByRole('button', { name: 'Nhập' });
const card = (id: string, deck_id: string): Card => ({ id, deck_id, word: id, lemma: id, meaning_vi: '["m"]', ipa: '', example: '', source_sentence: '', source_url: '', tags: '', meaning_source: 'dict', updated_at: 1, deleted_at: null, seq: 1 });

beforeEach(async () => {
  download.mockReset();
  ctx = makeServices();
  await seedDeck(ctx.db);
  await seedDeck(ctx.db, 'deck-news', 'Báo', 0);
});

describe('nhập', () => {
  test('dán kiểu Quizlet rồi nhập vào bộ Chung', async () => {
    show();
    await paste('bank\tbờ sông');
    expect(screen.getByRole('cell', { name: 'bank' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: 'bờ sông' })).toBeInTheDocument();
    await waitFor(() => expect(importButton()).toBeEnabled());
    await userEvent.click(importButton());
    expect(await screen.findByText(/Tạo mới 1/)).toBeInTheDocument();
    expect((await ctx.db.cards.toArray()).map((c) => c.deck_id)).toEqual(['deck-chung']);
  });
  test('file Anki: cột tag tự ghép', async () => {
    show();
    await upload('#separator:tab\n#tags column:3\nbank\tbờ\tx y\n');
    await waitFor(() => expect(screen.getByLabelText('Cột 3')).toHaveValue('tags'));
  });
  test('file Anki có guid và notetype: Từ, Nghĩa nhảy sang cột còn lại', async () => {
    show();
    await upload('#separator:tab\n#guid column:1\n#notetype column:2\n#tags column:5\nabc\tBasic\tword\tnghĩa\tt1\n');
    await waitFor(() => expect(screen.getByLabelText('Cột 3')).toHaveValue('word'));
    expect(screen.getByLabelText('Cột 1')).toHaveValue('skip');
    expect(screen.getByLabelText('Cột 2')).toHaveValue('skip');
    expect(screen.getByLabelText('Cột 4')).toHaveValue('meaning');
    expect(screen.getByLabelText('Cột 5')).toHaveValue('tags');
  });
  test('dòng tiêu đề không thành thẻ', async () => {
    show();
    await paste('word,meaning\nbank,bờ');
    expect(screen.getByLabelText('Dòng đầu là tiêu đề')).toBeChecked();
    expect(screen.queryByRole('cell', { name: 'word' })).not.toBeInTheDocument();
  });
  test('thiếu cột Nghĩa thì khoá nút', async () => {
    show();
    await paste('bank\tbờ');
    await userEvent.selectOptions(screen.getByLabelText('Cột 2'), 'skip');
    expect(importButton()).toBeDisabled();
    expect(screen.getByText(/Cần chọn cột Từ và cột Nghĩa/)).toBeInTheDocument();
  });
  test('lỗi đọc', async () => {
    show();
    await paste('"abc');
    expect(screen.getByRole('alert')).toHaveTextContent('dòng 1');
    expect(screen.queryByRole('button', { name: 'Nhập' })).not.toBeInTheDocument();
  });
  test('file không phải UTF-8', async () => {
    show();
    await upload(new Uint8Array([0xff, 0xfe, 0x62, 0x00]));
    expect(await screen.findByRole('alert')).toHaveTextContent('UTF-8');
    expect(screen.getByLabelText('Hoặc dán vào đây')).toHaveValue('');
  });
  test('file quá lớn', async () => {
    show();
    await upload('a'.repeat(MAX_BYTES + 1));
    expect(await screen.findByRole('alert')).toHaveTextContent('10 MB');
  });
  test('bấm hai lần chỉ nhập một lần', async () => {
    show();
    await paste('bank\tbờ');
    await userEvent.click(screen.getByRole('radio', { name: 'Tạo thẻ mới' }));
    await waitFor(() => expect(importButton()).toBeEnabled());
    await userEvent.dblClick(importButton());
    await screen.findByText(/Tạo mới 1/);
    expect(await ctx.db.cards.count()).toBe(1);
  });
});

describe('xuất', () => {
  test('tải CSV đúng bộ đã chọn', async () => {
    await ctx.db.cards.bulkPut([card('river', 'deck-chung'), card('news', 'deck-news')]);
    show();
    await screen.findByRole('option', { name: /^Báo/ });
    await userEvent.selectOptions(screen.getByLabelText('Bộ cần xuất'), 'deck-news');
    await userEvent.click(screen.getByRole('button', { name: 'Tải CSV' }));
    await waitFor(() => expect(download).toHaveBeenCalled());
    const [name, content] = download.mock.calls[0];
    expect(name).toBe('the.csv');
    expect(content).toContain('news');
    expect(content).not.toContain('river');
  });
  test('không có thẻ thì khoá nút', async () => {
    show();
    expect(await screen.findByText('Chưa có thẻ để xuất')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tải CSV' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tải TSV cho Anki' })).toBeDisabled();
  });
});

test('màn Thẻ có link sang Nhập và xuất', async () => {
  renderAt(<Cards store={ctx.store} lookup={vi.fn()} />, ctx.services);
  fireEvent.click(screen.getByRole('button', { name: 'Thêm thao tác' }));
  expect(await screen.findByRole('link', { name: 'Nhập và xuất' })).toHaveAttribute('href', '/import');
});
