import { useCallback, useEffect, useRef, useState } from 'react';
import { readCache, writeCache } from './cache';
import { describeError, UserError } from './errors';

export type Resource<T> = {
  data: T | null;
  error: string | null;
  loading: boolean;
  refreshing: boolean;
  /** Set while the data on screen is a saved copy that could not be refreshed. */
  staleSince: number | null;
  refresh: () => Promise<void>;
};

/** Shows the saved copy at once, then replaces it with live data. A failed refresh keeps the saved copy. */
export function useResource<T>(key: string, fetcher: () => Promise<T>, failure: string): Resource<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [staleSince, setStaleSince] = useState<number | null>(null);
  const run = useRef(0);
  const savedAt = useRef<number | null>(null);
  const latest = useRef(fetcher);
  latest.current = fetcher;

  const load = useCallback(async () => {
    const id = ++run.current;
    try {
      const fresh = await latest.current();
      if (id !== run.current) return;
      savedAt.current = Date.now();
      setData(fresh);
      setError(null);
      setStaleSince(null);
      void writeCache(key, fresh);
    } catch (cause) {
      if (id !== run.current) return;
      setError(cause instanceof UserError ? cause.message : describeError(cause, failure));
      setStaleSince(savedAt.current);
    } finally {
      if (id === run.current) setLoading(false);
    }
  }, [key, failure]);

  useEffect(() => {
    let active = true;
    savedAt.current = null;
    setData(null);
    setLoading(true);
    void readCache<T>(key).then(saved => {
      if (!active) return;
      if (saved) { savedAt.current = saved.savedAt; setData(saved.data); }
      void load();
    });
    return () => { active = false; run.current += 1; };
  }, [key, load]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  return { data, error, loading, refreshing, staleSince, refresh };
}
