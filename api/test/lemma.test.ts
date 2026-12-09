import { beforeEach, describe, expect, test } from 'vitest';
import { env } from './helpers';
import { candidates, resolveLemma } from '../src/lemma';

const seed = async (rows: [string, string, string[]][]) => {
  await env.DB.prepare('DELETE FROM dictionary').run();
  await env.DB.batch(rows.map(([word, pos, meanings]) =>
    env.DB.prepare('INSERT INTO dictionary (word, pos, ipa, meanings_json, examples_json) VALUES (?, ?, ?, ?, ?)')
      .bind(word, pos, '/x/', JSON.stringify(meanings), '[]')));
};

describe('candidates', () => {
  test('từ gốc đứng đầu, rồi các dạng bỏ hậu tố', () => {
    expect(candidates('  Bank ')[0]).toBe('bank');
    expect(candidates('studies')).toContain('study');
    expect(candidates('studied')).toContain('study');
    expect(candidates('stopped')).toContain('stop');
    expect(candidates('making')).toContain('make');
    expect(candidates('boxes')).toContain('box');
    expect(candidates('give up')).toEqual(['give up']);
  });
});

describe('resolveLemma', () => {
  beforeEach(() => seed([
    ['go', 'verb', ['Đi, đi đến.']],
    ['went', 'verb', ['Động từ quá khứ của go.']],
    ['child', 'noun', ['Đứa trẻ.']],
    ['children', 'noun', ['Số nhiều của child']],
    ['bank', 'noun', ['Bờ (sông, hồ).', 'Nhà ngân hàng.']],
    ['banks', 'verb', ['Động từ chia ở ngôi thứ ba số ít của bank']],
    ['good', 'adj', ['Tốt.']],
    ['better', 'adj', ['cấp so sánh của good', 'Hơn, tốt hơn.']],
    ['technique', 'noun', ['Kỹ thuật.']],
    ['give up', 'phrase', ['Bỏ cuộc.']],
    ['mother', 'noun', ['Mẹ, người mẹ của con.']],
  ]));

  test.each([['went', 'go'], ['children', 'child'], ['banks', 'bank'], ['better', 'good']])('%s → %s', async (word, lemma) => {
    const r = await resolveLemma(env.DB, word);
    expect(r.lemma).toBe(lemma);
    expect(r.entries.length).toBeGreaterThan(0);
  });
  test('từ có mục riêng không phải dạng biến thể giữ nguyên', async () => {
    expect((await resolveLemma(env.DB, 'bank')).lemma).toBe('bank');
    expect((await resolveLemma(env.DB, 'mother')).lemma).toBe('mother');
  });
  test('đoán bằng hậu tố; cụm từ tra nguyên cụm; từ lạ giữ dạng đã viết thường', async () => {
    expect((await resolveLemma(env.DB, 'Techniques')).lemma).toBe('technique');
    expect((await resolveLemma(env.DB, 'give up')).entries[0].meanings).toEqual(['Bỏ cuộc.']);
    expect(await resolveLemma(env.DB, '  ZzzQx ')).toEqual({ lemma: 'zzzqx', entries: [] });
  });
});
