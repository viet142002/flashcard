export interface SpeechPrefs { lang: 'en-US' | 'en-GB'; rate: number }

const KEY = 'speech';
const clamp = (rate: number) => Math.min(1.5, Math.max(0.5, rate));

// Per device on purpose (not synced): voices differ between machines.
export const speechPrefs = {
  get(): SpeechPrefs {
    let raw: Partial<SpeechPrefs> = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* broken value: use defaults */ }
    return {
      lang: raw.lang === 'en-GB' ? 'en-GB' : 'en-US',
      rate: typeof raw.rate === 'number' && Number.isFinite(raw.rate) ? clamp(raw.rate) : 1,
    };
  },
  set(p: SpeechPrefs) { localStorage.setItem(KEY, JSON.stringify({ lang: p.lang, rate: clamp(p.rate) })); },
};

// Reads text with the device voice. Does nothing where the browser has no speech synthesis.
export function speak(text: string, o: { lang?: string; rate?: number } = {}): void {
  if (typeof speechSynthesis === 'undefined' || !speechSynthesis) return;
  speechSynthesis.cancel(); // never queue behind a previous word
  const u = new SpeechSynthesisUtterance(text);
  const prefs = speechPrefs.get();
  u.lang = o.lang ?? prefs.lang;
  u.rate = o.rate ?? prefs.rate;
  speechSynthesis.speak(u);
}
