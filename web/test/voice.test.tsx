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
  expect(speechPrefs.get()).toEqual({ lang: 'en-US', rate: 1 });
  localStorage.setItem('speech', 'rác');
  expect(speechPrefs.get()).toEqual({ lang: 'en-US', rate: 1 });
  localStorage.setItem('speech', '{"lang":"fr-FR","rate":"nhanh"}');
  expect(speechPrefs.get()).toEqual({ lang: 'en-US', rate: 1 });
  speechPrefs.set({ lang: 'en-GB', rate: 9 });
  expect(speechPrefs.get()).toEqual({ lang: 'en-GB', rate: 1.5 });
  speechPrefs.set({ lang: 'en-GB', rate: 0.1 });
  expect(speechPrefs.get().rate).toBe(0.5);
});

test('speak dùng giọng và tốc độ đã chọn', () => {
  speechPrefs.set({ lang: 'en-GB', rate: 0.7 });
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
  expect(speechPrefs.get()).toEqual({ lang: 'en-GB', rate: 0.8 });
  fireEvent.click(screen.getByRole('button', { name: 'Nghe thử' }));
  expect(spoken.at(-1)).toMatchObject({ lang: 'en-GB', rate: 0.8 });
});
