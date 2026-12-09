import test from 'node:test';
import assert from 'node:assert/strict';
import { parseReply, callModel } from '../ai.mjs';
import { evaluate } from '../run-eval.mjs';
import { summarize } from '../score.mjs';

test('ngoặc nhọn ngoài JSON không làm hỏng việc đọc', () => {
  const json = '{"index":0,"meaning_vi":"bờ","note":"a {b}"}';
  assert.equal(parseReply(`<think>format {index}</think>${json}`, 1).meaning_vi, 'bờ');
  assert.equal(parseReply(`${json} ghi chú: {x}`, 1).meaning_vi, 'bờ');
});

test('gửi max_tokens đủ cho model suy luận', async () => {
  let body;
  const fetch = async (_url, init) => { body = JSON.parse(init.body); return new Response('{"result":{}}'); };
  await callModel('m', [], { fetch, accountId: 'a', token: 't' });
  assert.equal(body.max_tokens, 1024);
});

const sentences = [{ id: 1, word: 'Bank', sentence: 's1' }, { id: 2, word: 'bank', sentence: 's2' }];
const meanings = new Map([['bank', ['ngân hàng', 'bờ']]]);
const run = async (replies) => {
  const rows = [];
  const stopped = await evaluate({ sentences, meanings, models: ['a', 'b'],
    call: async () => replies.shift(), onRow: (row) => rows.push(row) });
  return { rows, stopped };
};

test('hết hạn mức thì dừng, không ghi dòng sai cho model', async () => {
  const { rows, stopped } = await run([{ text: '{"index":1,"meaning_vi":"bờ sông"}', ms: 900 }, { error: 'http 429' }]);
  assert.equal(stopped, true);
  assert.equal(rows.length, 1);
});

test('người chấm thấy nghĩa app sẽ đưa lên đầu; lỗi HTTP không có ms', async () => {
  const { rows } = await run([
    { text: '{"index":0,"meaning_vi":"bờ sông"}', ms: 900 },
    { text: '{"index":-1,"meaning_vi":"đê"}', ms: 800 },
    { error: 'http 500' },
    { error: 'timeout' },
  ]);
  assert.deepEqual(rows.map((r) => r.chosen), ['ngân hàng', '(tự dịch)', '', '']);
  assert.deepEqual(rows.map((r) => r.ms), [900, 800, '', 5000]);
});

test('p95 bỏ qua dòng không có ms', () => {
  const row = (ms) => ({ model: 'a', ok: '', ms, valid: false });
  assert.equal(summarize([row(100), row(null)]).a.p95ms, 100);
});

test('tắt suy luận để kịp 5 giây và đỡ tốn neuron', async () => {
  let body;
  const fetch = async (_url, init) => { body = JSON.parse(init.body); return new Response('{"result":{}}'); };
  await callModel('m', [], { fetch, accountId: 'a', token: 't' });
  assert.deepEqual(body.chat_template_kwargs, { enable_thinking: false });
});
