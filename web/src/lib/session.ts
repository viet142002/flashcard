const KEY = 'token';

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function createSession(storage: Storage) {
  const listeners = new Set<() => void>();
  const emit = () => listeners.forEach((fn) => fn());
  return {
    get: (): string | null => storage.getItem(KEY),
    set(token: string) { storage.setItem(KEY, token); emit(); },
    clear() { storage.removeItem(KEY); emit(); },
    onChange(fn: () => void): () => void { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

export type Session = ReturnType<typeof createSession>;

export const session = createSession(localStorage);
