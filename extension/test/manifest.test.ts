import { existsSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { buildManifest, extensionId } from '../src/manifest';

const cfg = { apiBase: 'https://flashcard-api.example.workers.dev', googleClientId: 'cid' };
const manifest = buildManifest(cfg, 'PUBKEY') as Record<string, any>;

describe('buildManifest', () => {
  test('Manifest V3 với quyền tối thiểu, không <all_urls> trong host_permissions', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(['storage', 'identity', 'activeTab']);
    expect(manifest.host_permissions).toContain('https://flashcard-api.example.workers.dev/*');
    expect(manifest.host_permissions).not.toContain('<all_urls>');
  });
  test('content script, service worker, menu, cài đặt và khoá', () => {
    expect(manifest.content_scripts[0]).toMatchObject({ matches: ['<all_urls>'], all_frames: false, run_at: 'document_idle', js: ['content.js'] });
    expect(manifest.background.service_worker).toBe('background.js');
    expect(manifest.action.default_popup).toBe('menu.html');
    expect(manifest.options_page).toBe('options.html');
    expect(manifest.key).toBe('PUBKEY');
  });
  test('có icon cho trình duyệt và thanh công cụ, file có thật', () => {
    expect(Object.keys(manifest.icons)).toEqual(['16', '32', '48', '128']);
    expect(manifest.action.default_icon).toEqual(manifest.icons);
    for (const file of Object.values(manifest.icons as Record<string, string>)) expect(existsSync(file)).toBe(true);
  });
  test('số bản lấy từ lúc phát hành', () => {
    expect(manifest.version).toBe('0.1.0');
    expect((buildManifest(cfg, 'k', '0.4.2') as any).version).toBe('0.4.2');
  });
  test('số bản Chrome không nạp được thì dừng lúc build', () => {
    for (const bad of ['0.2.0-beta', 'abc', '1.2.3.4.5', '']) expect(() => buildManifest(cfg, 'k', bad), bad).toThrow();
  });
  test('bỏ dấu gạch cuối của apiBase', () => {
    expect((buildManifest({ ...cfg, apiBase: cfg.apiBase + '/' }, 'k') as any).host_permissions).toContain(cfg.apiBase + '/*');
  });
});

describe('extensionId', () => {
  const keyA = Buffer.from('key-a').toString('base64');
  const keyB = Buffer.from('key-b').toString('base64');
  test('32 ký tự a-p, ổn định theo khoá, khác khoá ra ID khác', () => {
    expect(extensionId(keyA)).toMatch(/^[a-p]{32}$/);
    expect(extensionId(keyA)).toBe(extensionId(keyA));
    expect(extensionId(keyA)).not.toBe(extensionId(keyB));
  });
});
