export function buildGoogleAuthUrl(o: { clientId: string; redirectUri: string; nonce: string }): string {
  const q = new URLSearchParams({
    client_id: o.clientId, redirect_uri: o.redirectUri, response_type: 'id_token',
    scope: 'openid email', nonce: o.nonce, prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export function parseIdToken(redirectedUrl: string): string | null {
  try {
    return new URLSearchParams(new URL(redirectedUrl).hash.slice(1)).get('id_token');
  } catch {
    return null;
  }
}
