const DAY_MS = 86_400_000;
const enc = new TextEncoder();

export const toB64Url = (data: string | ArrayBuffer): string => {
  const bytes = typeof data === 'string' ? enc.encode(data) : new Uint8Array(data);
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};

export const fromB64Url = (s: string): Uint8Array => {
  const bin = atob(s.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
};

const hmacKey = (secret: string, usage: 'sign' | 'verify') =>
  crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);

export async function signSession(userId: string, secret: string, nowMs: number): Promise<string> {
  const body = toB64Url(JSON.stringify({ sub: userId, exp: nowMs + 30 * DAY_MS }));
  const sig = await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), enc.encode(body));
  return `${body}.${toB64Url(sig)}`;
}

export async function verifySession(token: string, secret: string, nowMs: number): Promise<string | null> {
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined) return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret, 'verify'), fromB64Url(sig), enc.encode(body));
    if (!ok) return null;
    const { sub, exp } = JSON.parse(new TextDecoder().decode(fromB64Url(body)));
    return typeof sub === 'string' && typeof exp === 'number' && exp > nowMs ? sub : null;
  } catch {
    return null;
  }
}
