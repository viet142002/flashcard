import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { toSql } from '../to-sql.mjs';

test('SQL chạy được khi có dấu nháy đơn', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(toSql([{ word: "o'clock", pos: 'adv', ipa: '', meanings: ["giờ 'đúng'"], examples: [] }]));
  const row = db.prepare('SELECT word, meanings_json FROM dictionary').get();
  assert.equal(row.word, "o'clock");
  assert.deepEqual(JSON.parse(row.meanings_json), ["giờ 'đúng'"]);
});
