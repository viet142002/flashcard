import { beforeEach, describe, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { signSession } from '../src/session';
import type { Deps, Env } from '../src/types';

let nextUuid = 0;
let profile = { sub: 'g', email: 'a@x.com' };
const deps: Deps = { verifyGoogle: async () => profile, runModel: async () => '', now: () => 5000, uuid: () => `adm-${++nextUuid}` };
const vars = { ...env, ADMIN_EMAILS: 'Boss@x.com', ALLOWED_EMAILS: 'old@x.com' } as Env;
const app = createApp(deps);

async function login(email: string) {
  profile = { sub: `sub-${email.toLowerCase()}`, email };
  const res = await app.request('/auth/google', { method: 'POST', body: JSON.stringify({ idToken: 't' }), headers: { 'Content-Type': 'application/json' } }, vars);
  return { status: res.status, ...(res.status === 200 ? await res.json<{ token: string; user: { id: string } }>() : { token: '', user: { id: '' } }) };
}
const call = (token: string, path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST') =>
  app.request(path, { method, body: body === undefined ? undefined : JSON.stringify(body), headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } }, vars);
const list = async (token: string) => (await (await call(token, '/admin/members')).json<{ members: Record<string, unknown>[] }>()).members;
const limitOf = async (id: string) => (await env.DB.prepare('SELECT ai_limit FROM users WHERE id = ?').bind(id).first<{ ai_limit: number }>())?.ai_limit;

beforeEach(async () => {
  await env.DB.batch(['users', 'decks', 'members'].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

describe('quản trị thành viên (FR-28)', () => {
  test('người thường nhận 403; không có phiên nhận 401', async () => {
    const user = await login('old@x.com');
    expect((await call(user.token, '/admin/members')).status).toBe(403);
    expect((await call(user.token, '/admin/members', { email: 'z@x.com' })).status).toBe(403);
    expect((await app.request('/admin/members', {}, vars)).status).toBe(401);
    expect((await call(await signSession('no-such-user', env.SESSION_SECRET, 5000), '/admin/members')).status).toBe(401);
  });

  test('admin trong secret đăng nhập được dù không nằm trong danh sách; mời rồi người đó vào được với hạn mức đã đặt', async () => {
    const boss = await login('boss@x.com');
    expect(boss.status).toBe(200);
    expect((await login('new@x.com')).status).toBe(403);
    expect((await call(boss.token, '/admin/members', { email: ' New@X.com ', aiLimit: 7 })).status).toBe(200);
    const added = await login('new@x.com');
    expect(added.status).toBe(200);
    expect(await limitOf(added.user.id)).toBe(7);
  });

  test('khoá chặn cả email trong ALLOWED_EMAILS, ngay với phiên đang mở; mở khoá thì vào lại', async () => {
    const boss = await login('boss@x.com');
    const old = await login('Old@x.com');
    expect((await call(boss.token, '/admin/members', { email: 'old@x.com', blocked: true })).status).toBe(200);
    expect((await call(old.token, '/decks')).status).toBe(401);
    expect((await login('old@x.com')).status).toBe(403);
    await call(boss.token, '/admin/members', { email: 'old@x.com', blocked: false });
    expect((await call(old.token, '/decks')).status).toBe(200);
  });

  test('sửa hạn mức ghi vào tài khoản đã có; chỉ khoá thì không đổi hạn mức', async () => {
    const boss = await login('boss@x.com');
    const old = await login('old@x.com');
    await env.DB.prepare('UPDATE users SET ai_limit = 9 WHERE id = ?').bind(old.user.id).run();
    await call(boss.token, '/admin/members', { email: 'old@x.com', blocked: true });
    expect(await limitOf(old.user.id)).toBe(9);
    await call(boss.token, '/admin/members', { email: 'old@x.com', aiLimit: 120 });
    expect(await limitOf(old.user.id)).toBe(120);
    expect((await list(boss.token)).find((m) => m.email === 'old@x.com')).toMatchObject({ aiLimit: 120, blocked: true });
  });

  test('danh sách gộp người được mời, tài khoản đã đăng ký, ALLOWED_EMAILS và admin, không trùng', async () => {
    const boss = await login('Boss@x.com');
    await call(boss.token, '/admin/members', { email: 'wait@x.com' });
    expect(await list(boss.token)).toEqual([
      { email: 'boss@x.com', registered: true, aiLimit: 50, used: 0, blocked: false, admin: true },
      { email: 'old@x.com', registered: false, aiLimit: 50, used: 0, blocked: false, admin: false },
      { email: 'wait@x.com', registered: false, aiLimit: 50, used: 0, blocked: false, admin: false },
    ]);
  });

  test('lượt AI hôm nay (theo ngày UTC) của từng người và của cả nhóm', async () => {
    const boss = await login('boss@x.com');
    const old = await login('old@x.com');
    await env.DB.batch(([[boss.user.id, '1970-01-01', 3], [old.user.id, '1970-01-01', 5], [old.user.id, '1969-12-31', 40]] as const)
      .map((v) => env.DB.prepare('INSERT OR REPLACE INTO ai_usage (user_id, day, count) VALUES (?, ?, ?)').bind(...v)));
    const body = await (await call(boss.token, '/admin/members')).json<{ members: { email: string; used: number }[]; ai: unknown }>();
    expect(body.members.map((m) => [m.email, m.used])).toEqual([['boss@x.com', 3], ['old@x.com', 5]]);
    expect(body.ai).toEqual({ used: 8, capacity: 2900 });
  });

  test('từ chối dữ liệu sai và không cho khoá admin', async () => {
    const boss = await login('boss@x.com');
    for (const body of [{}, { email: 'khong-phai-email' }, { email: 'a@x.com', aiLimit: -1 }, { email: 'a@x.com', aiLimit: 501 }, { email: 'a@x.com', aiLimit: 1.5 }, { email: 'a@x.com', blocked: 'yes' }, { email: 'boss@x.com', blocked: true }]) {
      expect((await call(boss.token, '/admin/members', body)).status, JSON.stringify(body)).toBe(400);
    }
  });

  test('DELETE /me xoá dòng members của mình, nhưng giữ dòng bị khoá để không tự mở khoá được', async () => {
    const boss = await login('boss@x.com');
    await call(boss.token, '/admin/members', { email: 'new@x.com' });
    await call(boss.token, '/admin/members', { email: 'old@x.com' });
    const invited = await login('new@x.com');
    const old = await login('old@x.com');
    await call(boss.token, '/admin/members', { email: 'old@x.com', blocked: true });
    await call(invited.token, '/me', undefined, 'DELETE');
    await call(old.token, '/me', undefined, 'DELETE');
    expect((await env.DB.prepare('SELECT email, blocked FROM members').all()).results).toEqual([{ email: 'old@x.com', blocked: 1 }]);
    expect((await login('old@x.com')).status).toBe(403);
  });
});
