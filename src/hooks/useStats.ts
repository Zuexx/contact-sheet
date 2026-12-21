import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { commands, type Counts, type Stats } from "../ipc/bindings";
import { countsById, statsError } from "../stats";

export interface StatsApi {
  stats: Stats | null;
  counts: ReadonlyMap<string, Counts>;
  error: string | null;
  loading: boolean;
  hasKey: boolean;
  refresh(): void;
  setKey(key: string): Promise<string | null>;
  generate(): Promise<{ key: string } | { error: string }>;
}

export function useStats(repo: string | null): StatsApi {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [hasKey, setHasKey] = useState(false);
  const seq = useRef(0);

  const refresh = useCallback(() => {
    const mine = ++seq.current;
    setLoading(true);
    commands.readStats().then(
      (s) => { if (mine === seq.current) { setStats(s); setError(null); } },
      (e: unknown) => { if (mine === seq.current) { setStats(null); setError(statsError(e)); } },
    ).finally(() => { if (mine === seq.current) setLoading(false); });
  }, []);

  useEffect(() => {
    if (repo === null) return;
    commands.getSettings().then((s) => setHasKey(s.has_stats_key), () => setHasKey(false));
    refresh();
  }, [repo, refresh]);

  const setKey = useCallback(async (key: string) => {
    try {
      const saved = await commands.setStatsKey(key);
      setHasKey(saved.has_stats_key);
      refresh();
      return null;
    } catch (e) {
      return String(e);
    }
  }, [refresh]);

  const generate = useCallback(async () => {
    try {
      const key = await commands.generateStatsKey();
      setHasKey(true);
      refresh();
      return { key };
    } catch (e) {
      return { error: String(e) };
    }
  }, [refresh]);

  const counts = useMemo(() => countsById(stats), [stats]);
  return { stats, counts, error, loading, hasKey, refresh, setKey, generate };
}
