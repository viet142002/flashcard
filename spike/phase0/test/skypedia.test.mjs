import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { toEntries } from '../convert-skypedia.mjs';

test('một Entry cho mỗi từ và từ loại, viết thường, bỏ nghĩa trùng', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE words (id INTEGER PRIMARY KEY, word TEXT, lang_code TEXT);
    CREATE TABLE definitions (id INTEGER PRIMARY KEY, definition TEXT, pos TEXT);
    CREATE TABLE word_definitions (id INTEGER PRIMARY KEY, word_id INTEGER, definition_id INTEGER, example TEXT);
    CREATE TABLE pronunciations (id INTEGER PRIMARY KEY, word_id INTEGER, ipa TEXT, region TEXT);
    INSERT INTO words VALUES (1,'Bank','en'), (2,'chó','vi');
    INSERT INTO definitions VALUES (1,'Bờ.','N'), (2,'Gửi tiền.','V'), (3,'Bờ.','N');
    INSERT INTO word_definitions VALUES (1,1,1,'On the bank.'), (2,1,2,NULL), (3,1,3,'On the bank.'), (4,2,1,NULL);
    INSERT INTO pronunciations VALUES (1,1,'/bæŋk/',NULL);
  `);
  assert.deepEqual([...toEntries(db)], [
    { word: 'bank', pos: 'noun', ipa: '/bæŋk/', meanings: ['Bờ.'], examples: ['On the bank.'] },
    { word: 'bank', pos: 'verb', ipa: '/bæŋk/', meanings: ['Gửi tiền.'], examples: [] },
  ]);
});
