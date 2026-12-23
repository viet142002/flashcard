import { createHash } from 'node:crypto';

const ICONS = Object.fromEntries([16, 32, 48, 128].map((s) => [s, `icons/${s}.png`]));

export function buildManifest(config: { apiBase: string; googleClientId: string }, publicKey: string, version = '0.1.0'): object {
  if (!/^\d+(\.\d+){0,3}$/.test(version)) throw new Error(`Số bản không hợp lệ: "${version}"`);
  return {
    icons: ICONS,
    manifest_version: 3,
    name: 'Flashcard từ vựng',
    version,
    description: 'Bôi đen một từ để xem nghĩa theo câu và lưu thành thẻ ôn.',
    key: publicKey,
    permissions: ['storage', 'identity', 'activeTab'],
    host_permissions: [`${config.apiBase.replace(/\/+$/, '')}/*`],
    background: { service_worker: 'background.js' },
    content_scripts: [{ matches: ['<all_urls>'], js: ['content.js'], run_at: 'document_idle', all_frames: false }],
    action: { default_popup: 'menu.html', default_title: 'Flashcard từ vựng', default_icon: ICONS },
    options_page: 'options.html',
  };
}

// Chrome derives the id from the public key: first 16 bytes of sha256(DER), each hex digit shifted to a-p.
export function extensionId(publicKeyBase64: string): string {
  const hex = createHash('sha256').update(Buffer.from(publicKeyBase64, 'base64')).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode('a'.charCodeAt(0) + parseInt(c, 16))).join('');
}
