import { beforeEach, describe, expect, test } from 'vitest';
import { env } from './helpers';
import { createApp } from '../src/app';
import { requireUser } from '../src/auth';
import { signSession, verifySession } from '../src/session';
import { verifyGoogleIdToken } from '../src/google';
import type { Deps, Env } from '../src/types';

const b64 = (data: string | ArrayBuffer) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};

async function makeKey() {
  const pair = await crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as CryptoKeyPair;
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
  return { pair, jwks: { keys: [jwk] } };
}

async function signJwt(pair: CryptoKeyPair, payload: object, header: object = { alg: 'RS256', kid: 'k1' }) {
  const body = `${b64(JSON.stringify(header))}.${b64(JSON.stringify(payload))}`;
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body));
  return `${body}.${b64(sig)}`;
}

describe('session token', () => {
  test('đúng thì lấy lại userId; sai chữ ký, hết hạn, rác thì null', async () => {
    const t = await signSession('u1', 's', 1000);
    expect(await verifySession(t, 's', 2000)).toBe('u1');
    expect(await verifySession(t, 'other', 2000)).toBeNull();
    expect(await verifySession(t, 's', 1000 + 31 * 86400_000)).toBeNull();
    expect(await verifySession('abc', 's', 2000)).toBeNull();
    expect(await verifySession(t.slice(0, -2) + 'xx', 's', 2000)).toBeNull();
  });
});

describe('verifyGoogleIdToken', () => {
  const nowS = () => Math.floor(Date.now() / 1000);
  const good = () => ({ iss: 'https://accounts.google.com', aud: 'web-client', sub: 'g1', email: 'a@x.com', email_verified: true, exp: nowS() + 3600 });
  const run = async (mutate: object = {}, header?: object, otherKey = false) => {
    const { pair, jwks } = await makeKey();
    const signer = otherKey ? (await makeKey()).pair : pair;
    const token = await signJwt(signer, { ...good(), ...mutate }, header);
    return verifyGoogleIdToken(token, env, async () => Response.json(jwks));
  };

  test('token hợp lệ', async () => {
    expect(await run()).toEqual({ sub: 'g1', email: 'a@x.com' });
  });
  test('từ chối aud lạ, hết hạn, chưa xác minh email, khoá lạ, alg none', async () => {
    expect(await run({ aud: 'someone-else' })).toBeNull();
    expect(await run({ exp: nowS() - 10 })).toBeNull();
    expect(await run({ email_verified: false })).toBeNull();
    expect(await run({ iss: 'https://evil.example' })).toBeNull();
    expect(await run({}, undefined, true)).toBeNull();
    expect(await run({}, { alg: 'none', kid: 'k1' })).toBeNull();
  });
});

describe('POST /auth/google', () => {
  let nextUuid = 0;
  const deps = (profile: { sub: string; email: string } | null): Deps => ({
    verifyGoogle: async () => profile, runModel: async () => '', now: () => 5000, uuid: () => `id-${++nextUuid}`,
  });
  const login = (d: Deps, allowed: string, body: object = { idToken: 't' }) =>
    createApp(d).request('/auth/google', { method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } },
      { ...env, ALLOWED_EMAILS: allowed } as Env);
  const count = async (sql: string) => (await env.DB.prepare(sql).first<{ n: number }>())!.n;

  beforeEach(async () => {
    nextUuid = 0;
    await env.DB.batch([env.DB.prepare('DELETE FROM users'), env.DB.prepare('DELETE FROM decks')]);
  });

  test('tài khoản mới: một user và đúng một bộ "Chung"; đăng nhập lại không tạo thêm', async () => {
    const d = deps({ sub: 'g1', email: 'A@X.com' });
    const res = await login(d, 'a@x.com');
    expect(res.status).toBe(200);
    const body = await res.json<{ token: string; user: { id: string; email: string } }>();
    expect(await verifySession(body.token, env.SESSION_SECRET, 5000)).toBe(body.user.id);
    await login(d, 'a@x.com');
    expect(await count('SELECT COUNT(*) n FROM users')).toBe(1);
    expect(await count("SELECT COUNT(*) n FROM decks WHERE name = 'Chung' AND is_default = 1")).toBe(1);
    expect(await count('SELECT COUNT(*) n FROM decks WHERE seq = 1')).toBe(1);
  });
  test('email ngoài danh sách → 403; so khớp không phân biệt hoa thường; danh sách trống đóng đăng ký', async () => {
    expect((await login(deps({ sub: 'g1', email: 'b@x.com' }), 'a@x.com')).status).toBe(403);
    expect((await login(deps({ sub: 'g2', email: 'a@x.com' }), ' A@x.com , c@x.com')).status).toBe(200);
    expect((await login(deps({ sub: 'g3', email: 'd@x.com' }), '')).status).toBe(403);
    expect(await count('SELECT COUNT(*) n FROM users')).toBe(1);
  });
  test('người dùng cũ bị bỏ khỏi danh sách → 403', async () => {
    const d = deps({ sub: 'g1', email: 'a@x.com' });
    expect((await login(d, 'a@x.com')).status).toBe(200);
    expect((await login(d, 'z@x.com')).status).toBe(403);
  });
  test('token Google sai → 401; thiếu idToken → 400', async () => {
    expect((await login(deps(null), 'a@x.com')).status).toBe(401);
    expect((await login(deps({ sub: 'g1', email: 'a@x.com' }), 'a@x.com', {})).status).toBe(400);
  });
});

test('route cần đăng nhập trả 401 khi thiếu hoặc sai token', async () => {
  const d: Deps = { verifyGoogle: async () => null, runModel: async () => '', now: () => 5000, uuid: () => 'x' };
  const app = createApp(d);
  app.get('/me/ping', requireUser(d), (c) => c.json({ id: c.get('userId') }));
  expect((await app.request('/me/ping', {}, env)).status).toBe(401);
  expect((await app.request('/me/ping', { headers: { Authorization: 'Bearer nope' } }, env)).status).toBe(401);
  const token = await signSession('u9', env.SESSION_SECRET, 5000);
  const ok = await app.request('/me/ping', { headers: { Authorization: `Bearer ${token}` } }, env);
  expect(await ok.json()).toEqual({ id: 'u9' });
});
