import type { Settings } from '../types';

export const englishVoices = (): SpeechSynthesisVoice[] =>
  typeof speechSynthesis === 'undefined' ? [] : speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));

// voiceURI '' or a voice this machine does not have: the browser's default US English voice.
export function speak(text: string, s: Pick<Settings, 'voiceURI' | 'rate'>): void {
  speechSynthesis.cancel(); // never queue behind a previous word
  const u = new SpeechSynthesisUtterance(text);
  const voice = englishVoices().find((v) => v.voiceURI === s.voiceURI);
  if (voice) u.voice = voice;
  u.lang = voice?.lang ?? 'en-US';
  u.rate = s.rate;
  speechSynthesis.speak(u);
}
