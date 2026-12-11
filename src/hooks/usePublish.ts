import { useCallback, useEffect, useReducer, useState } from "react";
import { commands, type Progress, type PublishState } from "../ipc/bindings";
import { commitMessage, tally } from "../commitMessage";
import { polls, transition, type Phase } from "../publishFlow";

export const PROGRESS_EVERY_MS = 20_000;

export interface PublishApi {
  phase: Phase;
  open: boolean;
  snapshot: PublishState | null;
  progress: Progress | null;
  error: string | null;
  note: string | null;
  show(): Promise<void>;
  hide(): void;
  publish(): Promise<void>;
  retry(): Promise<void>;
  recheck(): Promise<void>;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function usePublish(reload: () => Promise<void>, ready: boolean): PublishApi {
  const [phase, dispatch] = useReducer(transition, "idle");
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<PublishState | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const state = await commands.publishState();
    setSnapshot(state);
    dispatch({ kind: "open", state });
    return state;
  }, []);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    void (async () => {
      try {
        await commands.syncMain();
        if (alive) await reload();
      } catch (e) {
        if (alive) setNote(message(e));
      }
      if (alive) await refresh().catch(() => {});
    })();
    return () => { alive = false; };
  }, [ready, reload, refresh]);

  useEffect(() => {
    if (!polls(phase)) return;
    let alive = true;
    const tick = () => {
      commands.publishProgress().then((p) => {
        if (!alive) return;
        setProgress(p);
        dispatch({ kind: "progress", progress: p });
      }, () => {});
    };
    tick();
    const timer = setInterval(tick, PROGRESS_EVERY_MS);
    return () => { alive = false; clearInterval(timer); };
  }, [phase]);

  const show = useCallback(async () => {
    setOpen(true);
    setNote(null);
    setSnapshot(null);
    try {
      await commands.syncMain();
    } catch (e) {
      setNote(message(e));
    }
    await reload();
    await refresh().catch((e: unknown) => setError(message(e)));
    await commands.publishProgress().then((p) => {
      setProgress(p);
      dispatch({ kind: "progress", progress: p });
    }, () => {});
  }, [reload, refresh]);

  const hide = useCallback(() => setOpen(false), []);
  const recheck = useCallback(async () => {
    await refresh().catch((e: unknown) => setError(message(e)));
  }, [refresh]);

  const push = useCallback(async () => {
    try {
      await commands.publishPush();
      setError(null);
      dispatch({ kind: "pushed" });
    } catch (e) {
      setError(message(e));
      dispatch({ kind: "pushFailed" });
    }
    await refresh().catch(() => {});
  }, [refresh]);

  const publish = useCallback(async () => {
    if (snapshot === null) return;
    dispatch({ kind: "start" });
    setError(null);
    setProgress(null);
    try {
      await commands.publishCommit(commitMessage(tally(snapshot.changes)));
      dispatch({ kind: "committed" });
    } catch (e) {
      setError(message(e));
      dispatch({ kind: "commitFailed" });
      return;
    }
    await reload();
    await push();
  }, [snapshot, reload, push]);

  const retry = useCallback(async () => {
    dispatch({ kind: "retry" });
    setProgress(null);
    await push();
  }, [push]);

  return { phase, open, snapshot, progress, error, note, show, hide, publish, retry, recheck };
}
