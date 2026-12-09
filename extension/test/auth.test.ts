import { expect, test } from 'vitest';
import { buildGoogleAuthUrl, parseIdToken } from '../src/lib/auth';

test('URL đăng nhập có đủ tham số', () => {
  const url = new URL(buildGoogleAuthUrl({ clientId: 'cid', redirectUri: 'https://abc.chromiumapp.org/', nonce: 'n1' }));
  expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: 'cid', redirect_uri: 'https://abc.chromiumapp.org/', response_type: 'id_token',
    scope: 'openid email', nonce: 'n1', prompt: 'select_account' });
});

test('đọc id_token trong phần #, null khi lỗi hoặc thiếu', () => {
  expect(parseIdToken('https://x.chromiumapp.org/#id_token=abc&state=1')).toBe('abc');
  expect(parseIdToken('https://x.chromiumapp.org/#error=access_denied')).toBeNull();
  expect(parseIdToken('https://x.chromiumapp.org/')).toBeNull();
  expect(parseIdToken('không phải url')).toBeNull();
});
