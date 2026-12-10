import { fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { speak, speechPrefs } from '../src/lib/speech';
import { Settings } from '../src/pages/Settings';
import { makeServices, renderAt } from './helpers';

let spoken: { text: string; lang: string; rate: number }[];
beforeEach(() => {
  localStorage.clear();
  spoken = [];
  vi.stubGlobal('SpeechSynthesisUtterance', class { text: string; lang = ''; rate = 1; constructor(t: string) { this.text = t; } });
  vi.stubGlobal('speechSynthesis', { speak: (u: { text: string; lang: string; rate: number }) => spoken.push(u), cancel: () => {} });
});
afterEach(() => { vi.unstubAllGlobals(); });

test('mặc định giọng Mỹ, tốc độ 1; giá trị hỏng về mặc định; tốc độ kẹp trong 0,5–1,5', () => {
  expect(speechPrefs.get()).toEqual({ lang: 'en-US', rate: 1, voiceURI: '' });
  localStorage.setItem('speech', 'rác');
  expect(speechPrefs.get()).toEqual({ lang: 'en-US', rate: 1, voiceURI: '' });
  localStorage.setItem('speech', '{"lang":"fr-FR","rate":"nhanh"}');
  expect(speechPrefs.get()).toEqual({ lang: 'en-US', rate: 1, voiceURI: '' });
  speechPrefs.set({ lang: 'en-GB', rate: 9, voiceURI: '' });
  expect(speechPrefs.get()).toEqual({ lang: 'en-GB', rate: 1.5, voiceURI: '' });
  speechPrefs.set({ lang: 'en-GB', rate: 0.1, voiceURI: '' });
  expect(speechPrefs.get().rate).toBe(0.5);
});

test('speak dùng giọng và tốc độ đã chọn', () => {
  speechPrefs.set({ lang: 'en-GB', rate: 0.7, voiceURI: '' });
  speak('bank');
  expect(spoken).toMatchObject([{ text: 'bank', lang: 'en-GB', rate: 0.7 }]);
});

test('Cài đặt: chọn giọng, kéo tốc độ, Nghe thử', () => {
  const ctx = makeServices();
  renderAt(<Settings api={ctx.api} db={ctx.db} sync={ctx.sync} session={ctx.session} onSignOut={() => {}} />, ctx.services);
  const voice = screen.getByLabelText('Giọng') as HTMLSelectElement;
  expect([...voice.options].map((o) => o.textContent)).toEqual(['Giọng Mỹ', 'Giọng Anh']);
  fireEvent.change(voice, { target: { value: 'en-GB' } });
  fireEvent.change(screen.getByLabelText(/Tốc độ đọc/), { target: { value: '0.8' } });
  expect(speechPrefs.get()).toEqual({ lang: 'en-GB', rate: 0.8, voiceURI: '' });
  fireEvent.click(screen.getByRole('button', { name: 'Nghe thử' }));
  expect(spoken.at(-1)).toMatchObject({ lang: 'en-GB', rate: 0.8 });
});

test('chọn giọng cụ thể của thiết bị: speak dùng đúng giọng đó', () => {
  const daniel = { voiceURI: 'v-gb', name: 'Daniel', lang: 'en-GB' };
  vi.stubGlobal('speechSynthesis', { speak: (u: (typeof spoken)[number]) => spoken.push(u), cancel: () => {}, getVoices: () => [daniel, { voiceURI: 'v-vi', name: 'An', lang: 'vi-VN' }] });
  const ctx = makeServices();
  renderAt(<Settings api={ctx.api} db={ctx.db} sync={ctx.sync} session={ctx.session} onSignOut={() => {}} />, ctx.services);
  const select = screen.getByLabelText(/Giọng cụ thể/) as HTMLSelectElement;
  expect([...select.options].map((o) => o.value)).toEqual(['', 'v-gb']);
  fireEvent.change(select, { target: { value: 'v-gb' } });
  speak('bank');
  expect(spoken.at(-1)).toMatchObject({ voice: daniel, lang: 'en-GB' });
});
