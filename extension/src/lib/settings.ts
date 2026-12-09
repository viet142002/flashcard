import type { Settings } from '../types';

export const DEFAULT_SETTINGS: Settings = { mode: 'click', delayMs: 500, defaultDeckId: null, disabledHosts: [] };

export function normalizeSettings(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const delay = typeof r.delayMs === 'number' && Number.isFinite(r.delayMs) ? Math.round(r.delayMs) : DEFAULT_SETTINGS.delayMs;
  const hosts = Array.isArray(r.disabledHosts) ? r.disabledHosts : [];
  return {
    mode: r.mode === 'auto' ? 'auto' : 'click',
    delayMs: Math.min(2000, Math.max(200, delay)),
    defaultDeckId: typeof r.defaultDeckId === 'string' ? r.defaultDeckId : null,
    disabledHosts: [...new Set(hosts.filter((h): h is string => typeof h === 'string').map((h) => h.trim().toLowerCase()).filter(Boolean))],
  };
}
