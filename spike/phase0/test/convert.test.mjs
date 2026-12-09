import test from 'node:test';
import assert from 'node:assert/strict';
import { toEntry } from '../convert-wiktionary.mjs';

const raw = {
  word: 'Bank', pos: 'noun', lang_code: 'en',
  sounds: [{ ipa: '/bæŋk/' }],
  translations: [{ code: 'vi', word: 'ngân hàng' }, { code: 'fr', word: 'banque' }],
  senses: [{ translations: [{ lang_code: 'vi', word: 'ngân hàng' }, { lang_code: 'vi', word: 'bờ' }],
             examples: [{ text: 'The river burst its banks.' }] }],
};

test('lấy nghĩa tiếng Việt, bỏ trùng', () => {
  assert.deepEqual(toEntry(raw), { word: 'bank', pos: 'noun', ipa: '/bæŋk/',
    meanings: ['ngân hàng', 'bờ'], examples: ['The river burst its banks.'] });
});

test('không có nghĩa tiếng Việt hoặc không phải tiếng Anh thì null', () => {
  assert.equal(toEntry({ ...raw, translations: [], senses: [] }), null);
  assert.equal(toEntry({ ...raw, lang_code: 'fr' }), null);
});
