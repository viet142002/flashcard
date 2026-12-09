import { liveQuery } from 'dexie';
import { useEffect, useRef, useState } from 'react';

// Re-runs the query whenever the IndexedDB tables it read change; keeps loading and error visible so screens can show all four states.
export function useLive<T>(querier: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(querier);
  latest.current = querier;

  useEffect(() => {
    setState((s) => ({ data: s.data }));
    const sub = liveQuery(() => latest.current()).subscribe({
      next: (data) => setState({ data }),
      error: (e: unknown) => setState({ error: e instanceof Error ? e.message : 'Không đọc được dữ liệu.' }),
    });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);

  return { data: state.data, error: state.error, loading: state.data === undefined && !state.error, retry: () => setAttempt((n) => n + 1) };
}
