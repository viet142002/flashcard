const LATEST = 'https://api.github.com/repos/viet142002/flashcard/releases/latest';
export const DOWNLOAD_URL = 'https://github.com/viet142002/flashcard/releases/latest/download/flashcard-extension.zip';
const DAY = 86_400_000;

const newer = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0);
  return false;
};

// The released version when it is newer than this one, else ''. A load-unpacked extension never updates itself.
export async function availableUpdate(o: {
  current: string; now: number; fetch: typeof fetch;
  storage: { get(k: string): Promise<unknown>; set(v: Record<string, unknown>): Promise<void> };
}): Promise<string> {
  let seen = (await o.storage.get('release')) as { at: number; version: string } | undefined;
  if (!seen || o.now - seen.at >= DAY) {
    let version = seen?.version ?? ''; // a failed check keeps what was known and still counts for today
    try {
      const res = await o.fetch(LATEST);
      if (res.ok) {
        const { tag_name } = (await res.json()) as { tag_name?: unknown };
        version = typeof tag_name === 'string' && /^v\d+(\.\d+)*$/.test(tag_name) ? tag_name.slice(1) : '';
      }
    } catch { /* offline: ask again tomorrow */ }
    seen = { at: o.now, version };
    await o.storage.set({ release: seen });
  }
  return seen.version && newer(seen.version, o.current) ? seen.version : '';
}
