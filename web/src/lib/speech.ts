// Reads text with the device voice. Does nothing where the browser has no speech synthesis.
export function speak(text: string, o: { lang?: string; rate?: number } = {}): void {
  if (typeof speechSynthesis === 'undefined' || !speechSynthesis) return;
  speechSynthesis.cancel(); // never queue behind a previous word
  const u = new SpeechSynthesisUtterance(text);
  u.lang = o.lang ?? 'en-US';
  u.rate = o.rate ?? 1;
  speechSynthesis.speak(u);
}
