import type { PickedText, Settings } from '../types';
import { isLookupable } from './sentence';

const AUTO_MAX_WORDS = 5;

export interface TriggerOptions {
  getSettings(): Settings;
  setTimer?: typeof setTimeout;
  clearTimer?: typeof clearTimeout;
  onIcon(sel: PickedText): void;
  onOpen(sel: PickedText): void;
  onHide(): void;
}

export function createTrigger(o: TriggerOptions) {
  const set = o.setTimer ?? setTimeout;
  const clear = o.clearTimer ?? clearTimeout;
  let pending: ReturnType<typeof setTimeout> | null = null;
  let lastKey: string | null = null;

  const cancel = () => { if (pending !== null) clear(pending); pending = null; };
  const keyOf = (s: PickedText) => `${s.text}|${s.rect.left},${s.rect.top},${s.rect.right},${s.rect.bottom}`;

  return {
    select(sel: PickedText | null) {
      if (!sel || !isLookupable(sel.text)) {
        cancel(); lastKey = null; o.onHide();
        return;
      }
      const key = keyOf(sel);
      if (key === lastKey) return; // same selection again must not restart the wait
      cancel();
      lastKey = key;
      const { mode, delayMs } = o.getSettings();
      if (mode === 'auto' && sel.words <= AUTO_MAX_WORDS) {
        pending = set(() => { pending = null; o.onOpen(sel); }, delayMs);
      } else {
        o.onIcon(sel);
      }
    },
    dispose() { cancel(); },
  };
}
