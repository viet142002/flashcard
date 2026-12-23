import type { Settings } from '../types';

export const WORDS_TTL = 6 * 3_600_000; // FR-29: the server list is read whole, so not on every page

export const DEFAULT_SETTINGS: Settings = { mode: 'click', delayMs: 500, defaultDeckId: null, disabledHosts: [], voiceURI: '', rate: 1, highlight: true };

export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const delay = typeof r.delayMs === 'number' && Number.isFinite(r.delayMs) ? Math.round(r.delayMs) : DEFAULT_SETTINGS.delayMs;
  const hosts = Array.isArray(r.disabledHosts) ? r.disabledHosts : [];
  return {
    mode: r.mode === 'auto' ? 'auto' : 'click',
    delayMs: Math.min(2000, Math.max(200, delay)),
    defaultDeckId: typeof r.defaultDeckId === 'string' ? r.defaultDeckId : null,
    voiceURI: typeof r.voiceURI === 'string' ? r.voiceURI : '',
    rate: typeof r.rate === 'number' && Number.isFinite(r.rate) ? Math.min(1.5, Math.max(0.5, r.rate)) : 1,
    highlight: r.highlight !== false,
    disabledHosts: [...new Set(hosts.filter((h): h is string => typeof h === 'string').map((h) => h.trim().toLowerCase()).filter(Boolean))],
  };
}
