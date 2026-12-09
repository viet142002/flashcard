import { expect, test } from 'vitest';
import { env } from './helpers';
import { chunkDictionary } from '../scripts/dictionary-sql';

const e = (word: string, pos: string, meanings: string[], extra: object = {}) => ({ word, pos, ipa: '', meanings, examples: [] as string[], ...extra });

test('mục trùng (word, pos) sau khi viết thường được gộp, không mất nghĩa', () => {
  const sql = chunkDictionary([e('Bank', 'noun', ['Bờ.', 'Nhà băng.'], { ipa: '/bæŋk/' }), e('bank', 'noun', ['Nhà băng.', 'Đống.']), e('bank', 'verb', ['Gửi.'])], 10);
  expect(sql).toHaveLength(1);
  expect(sql[0].split('\n').filter(Boolean)).toHaveLength(2);
  expect(sql[0]).toContain('["Bờ.","Nhà băng.","Đống."]');
  expect(sql[0]).toContain('/bæŋk/');
});

test('không phần nào vượt maxRows và tổng bằng số mục duy nhất', () => {
  const entries = Array.from({ length: 25 }, (_, i) => e(`w${i}`, 'noun', ['x']));
  const parts = chunkDictionary([...entries, e('W0', 'noun', ['y'])], 10);
  expect(parts.map((p) => p.split('\n').filter(Boolean).length)).toEqual([10, 10, 5]);
});

test('dấu nháy đơn và xuống dòng trong dữ liệu không làm vỡ SQL; chạy được trên D1 và đọc lại đúng', async () => {
  await env.DB.prepare('DELETE FROM dictionary').run();
  const [sql] = chunkDictionary([e("o'clock", 'adv', ["giờ 'đúng'", 'dòng 1\ndòng 2'], { ipa: "/ə'klɒk/" })], 10);
  await env.DB.exec(sql);
  const row = await env.DB.prepare('SELECT word, ipa, meanings_json FROM dictionary').first<{ word: string; ipa: string; meanings_json: string }>();
  expect(row!.word).toBe("o'clock");
  expect(row!.ipa).toBe("/ə'klɒk/");
  expect(JSON.parse(row!.meanings_json)).toEqual(["giờ 'đúng'", 'dòng 1\ndòng 2']);
});
