export interface SpeechPrefs { lang: 'en-US' | 'en-GB'; rate: number; voiceURI: string }

const KEY = 'speech';
export const englishVoices = (): SpeechSynthesisVoice[] =>
  typeof speechSynthesis === 'undefined' || !speechSynthesis?.getVoices ? [] : speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
const clamp = (rate: number) => Math.min(1.5, Math.max(0.5, rate));

// Per device on purpose (not synced): voices differ between machines.
export const speechPrefs = {
  get(): SpeechPrefs {
    let raw: Partial<SpeechPrefs> = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* broken value: use defaults */ }
    return {
      lang: raw.lang === 'en-GB' ? 'en-GB' : 'en-US',
      voiceURI: typeof raw.voiceURI === 'string' ? raw.voiceURI : '',
      rate: typeof raw.rate === 'number' && Number.isFinite(raw.rate) ? clamp(raw.rate) : 1,
    };
  },
  set(p: SpeechPrefs) { localStorage.setItem(KEY, JSON.stringify({ ...p, rate: clamp(p.rate) })); },
};

export const canSpeak = (): boolean => typeof speechSynthesis !== 'undefined' && !!speechSynthesis;

// Reads text with the device voice. Does nothing where the browser has no speech synthesis.
export function speak(text: string, o: { lang?: string; rate?: number } = {}): void {
  if (typeof speechSynthesis === 'undefined' || !speechSynthesis) return;
  speechSynthesis.cancel(); // never queue behind a previous word
  const u = new SpeechSynthesisUtterance(text);
  const prefs = speechPrefs.get();
  // A chosen voice wins over the accent; one this device does not have is ignored.
  const voice = o.lang ? undefined : englishVoices().find((v) => v.voiceURI === prefs.voiceURI);
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? o.lang ?? prefs.lang;
  u.rate = o.rate ?? prefs.rate;
  speechSynthesis.speak(u);
}
