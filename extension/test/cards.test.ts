import { describe, expect, test } from 'vitest';
import { buildSave, buildUndo, cleanUrl, type SaveInput } from '../src/lib/cards';

const input = (over: Partial<SaveInput> = {}): SaveInput => ({
  cardId: '00000000-0000-4000-8000-000000000101', deckId: '00000000-0000-4000-8000-000000000001',
  word: 'Banks', lemma: 'bank', ipa: '/bæŋk/', example: 'On the bank.', sentenceVi: '', sentence: 'We sat on the banks.',
  url: 'https://a.test/p', tags: 'news', meanings: [{ text: 'bờ sông', from: 'ai' }, { text: 'ngân hàng', from: 'dict' }], now: 1000, ...over,
});

describe('buildSave', () => {
  test('thẻ đủ cột và review_state mới đến hạn ngay', () => {
    const [card, state] = buildSave(input());
    expect(card).toEqual({ table: 'cards', row: {
      id: '00000000-0000-4000-8000-000000000101', deck_id: '00000000-0000-4000-8000-000000000001', word: 'Banks', lemma: 'bank',
      meaning_vi: '["bờ sông","ngân hàng"]', ipa: '/bæŋk/', example: 'On the bank.', source_sentence: 'We sat on the banks.', sentence_vi: '',
      source_url: 'https://a.test/p', tags: 'news', meaning_source: 'ai', updated_at: 1000, deleted_at: null } });
    expect(state).toEqual({ table: 'review_states', row: {
      card_id: '00000000-0000-4000-8000-000000000101', state: 0, due_at: 1000, last_review_at: null,
      stability: 0, difficulty: 0, reps: 0, lapses: 0, updated_at: 1000 } });
  });
  test('meaning_source: ai nếu có nghĩa AI, manual nếu có nghĩa tự gõ, còn lại dict; lemma viết thường', () => {
    const src = (meanings: SaveInput['meanings'], lemma = 'Bank') => (buildSave(input({ meanings, lemma }))[0].row as { meaning_source: string; lemma: string });
    expect(src([{ text: 'a', from: 'manual' }, { text: 'b', from: 'ai' }]).meaning_source).toBe('ai');
    expect(src([{ text: 'a', from: 'manual' }, { text: 'b', from: 'dict' }]).meaning_source).toBe('manual');
    expect(src([{ text: 'a', from: 'dict' }]).meaning_source).toBe('dict');
    expect(src([{ text: 'a', from: 'dict' }]).lemma).toBe('bank');
  });
  test('không nghĩa nào hoặc toàn nghĩa rỗng → ném lỗi', () => {
    expect(() => buildSave(input({ meanings: [] }))).toThrow();
    expect(() => buildSave(input({ meanings: [{ text: '   ', from: 'manual' }] }))).toThrow();
  });
  test('cùng đầu vào cho kết quả giống hệt (bấm Lưu hai lần là upsert)', () => {
    expect(buildSave(input())).toEqual(buildSave(input()));
  });
  test('nghĩa được cắt khoảng trắng và bỏ nghĩa rỗng', () => {
    const row = buildSave(input({ meanings: [{ text: ' a ', from: 'manual' }, { text: '', from: 'manual' }] }))[0].row as { meaning_vi: string };
    expect(row.meaning_vi).toBe('["a"]');
  });
});

describe('buildUndo', () => {
  test('xoá mềm với thời gian lớn hơn lần lưu, kể cả khi đồng hồ lùi', () => {
    const [card] = buildUndo(input({ now: 1000 }), 500);
    const row = card.row as { deleted_at: number; updated_at: number };
    expect(row.deleted_at).toBe(1001);
    expect(row.updated_at).toBe(1001);
    expect((buildUndo(input({ now: 1000 }), 5000)[0].row as { deleted_at: number }).deleted_at).toBe(5000);
  });
});

test('cleanUrl cắt URL quá dài (API từ chối trên 2048 ký tự) mà không vứt URL ngắn', () => {
  const long = 'https://a.test/p?token=' + 'x'.repeat(3000);
  expect(cleanUrl(long)).toBe('https://a.test/p');
  expect(cleanUrl('https://a.test/' + 'y'.repeat(3000)).length).toBeLessThanOrEqual(2048);
  expect(cleanUrl('https://a.test/p?x=1')).toBe('https://a.test/p?x=1');
});

test('cleanUrl', () => {
  expect(cleanUrl('https://a.test/p?x=1#frag')).toBe('https://a.test/p?x=1');
  expect(cleanUrl('http://a.test/')).toBe('http://a.test/');
  expect(cleanUrl('chrome://settings')).toBe('');
  expect(cleanUrl('file:///a')).toBe('');
  expect(cleanUrl('rác')).toBe('');
});

test('cleanUrl bỏ token, mật khẩu và khoá trong URL, giữ tham số thường', () => {
  expect(cleanUrl('https://u:pw@a.test/p?id=7&access_token=abc&q=x&API_KEY=1&sig=2&password=3&code=4&sessionid=5')).toBe('https://a.test/p?id=7&q=x');
  expect(cleanUrl('https://a.test/p?X-Amz-Signature=1&auth=2&author=nam&keyword=k')).toBe('https://a.test/p?author=nam&keyword=k');
});
