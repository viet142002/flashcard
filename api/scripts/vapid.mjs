// FR-14: makes the Web Push key pair and stores both halves as Worker secrets. The private key is never printed or saved.
// Run once from api/: node scripts/vapid.mjs   (running it again invalidates every existing reminder subscription)
import { spawnSync } from 'node:child_process';

const { publicKey, privateKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const put = (name, value) => {
  const r = spawnSync('npx', ['wrangler', 'secret', 'put', name], { input: value, stdio: ['pipe', 'inherit', 'inherit'], shell: true });
  if (r.status !== 0) process.exit(1);
};
put('VAPID_PRIVATE_KEY', (await crypto.subtle.exportKey('jwk', privateKey)).d);
put('VAPID_PUBLIC_KEY', Buffer.from(await crypto.subtle.exportKey('raw', publicKey)).toString('base64url'));
