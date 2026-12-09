import { useCallback, useEffect, useRef, useState } from "react";

export const SAVE_DELAY_MS = 400;

export interface Text { title: string; caption: string }

export interface Autosave {
  schedule(text: Text): void;
  flush(): void;
  error: string | null;
}

export function useAutosave(save: (text: Text) => Promise<void>): Autosave {
  const pending = useRef<Text | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const [error, setError] = useState<string | null>(null);

  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const text = pending.current;
    if (text === null) return;
    pending.current = null;
    chain.current = chain.current.then(() => save(text)).then(
      () => setError(null),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    );
  }, [save]);

  const schedule = useCallback((text: Text) => {
    pending.current = text;
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  }, [flush]);

  useEffect(() => flush, [flush]);

  return { schedule, flush, error };
}
