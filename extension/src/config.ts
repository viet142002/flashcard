declare const __CONFIG__: { apiBase: string; googleClientId: string; webUrl: string } | undefined;

// Filled in by scripts/build.mjs from config.json; public values only.
export const config = typeof __CONFIG__ !== 'undefined' ? __CONFIG__ : { apiBase: '', googleClientId: '', webUrl: '' };
