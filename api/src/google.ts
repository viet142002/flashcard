import { fromB64Url } from './session';
import type { Env } from './types';

const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = ['accounts.google.com', 'https://accounts.google.com'];
let cached: { keys: JsonWebKey[]; at: number } | null = null;

async function loadKeys(fetchJwks: typeof fetch | undefined): Promise<JsonWebKey[]> {
  // shortcut: only the real Google fetch is cached, tests pass their own fetch; refresh hourly.
  if (!fetchJwks && cached && Date.now() - cached.at < 3_600_000) return cached.keys;
  const res = await (fetchJwks ?? fetch)(JWKS_URL);
  const { keys } = await res.json<{ keys: JsonWebKey[] }>();
  if (!fetchJwks) cached = { keys, at: Date.now() };
  return keys;
}

export async function verifyGoogleIdToken(
  idToken: string, env: Env, fetchJwks?: typeof fetch,
): Promise<{ sub: string; email: string } | null> {
  try {
    const [h, p, s, extra] = idToken.split('.');
    if (!h || !p || !s || extra !== undefined) return null;
    const dec = (part: string) => JSON.parse(new TextDecoder().decode(fromB64Url(part)));
    const header = dec(h), claims = dec(p);
    if (header.alg !== 'RS256') return null;
    const jwk = (await loadKeys(fetchJwks)).find((k) => (k as { kid?: string }).kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64Url(s), new TextEncoder().encode(`${h}.${p}`));
    const audiences = env.GOOGLE_CLIENT_IDS.split(',').map((a) => a.trim()).filter(Boolean);
    const verified = claims.email_verified === true || claims.email_verified === 'true';
    if (!ok || !ISSUERS.includes(claims.iss) || !audiences.includes(claims.aud)) return null;
    if (!(claims.exp * 1000 > Date.now()) || !verified || !claims.sub || !claims.email) return null;
    return { sub: String(claims.sub), email: String(claims.email) };
  } catch {
    return null;
  }
}
