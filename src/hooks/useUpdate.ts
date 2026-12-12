import { useCallback, useEffect, useRef, useState } from "react";
import { commands, events, type UpdateInfo } from "../ipc/bindings";
import { CHECK_EVERY_MS, FIRST_CHECK_MS } from "../update";

export type UpdateState =
  | { kind: "idle" }
  | { kind: "available"; info: UpdateInfo; error?: string }
  | { kind: "downloading"; info: UpdateInfo; done: number; total: number | null };

export interface UpdateApi {
  state: UpdateState;
  open: boolean;
  show(): void;
  close(): void;
  install(): void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useUpdate(): UpdateApi {
  const [state, setState] = useState<UpdateState>({ kind: "idle" });
  const [open, setOpen] = useState(false);
  const current = useRef(state);
  current.current = state;

  const check = useCallback(() => {
    if (current.current.kind === "downloading") return;
    commands.updateCheck().then(
      (info) => setState(info ? { kind: "available", info } : { kind: "idle" }),
      () => {},
    );
  }, []);

  useEffect(() => {
    const once = setTimeout(check, FIRST_CHECK_MS);
    const repeat = setInterval(check, CHECK_EVERY_MS);
    return () => { clearTimeout(once); clearInterval(repeat); };
  }, [check]);

  useEffect(() => {
    let alive = true;
    let unlisten: (() => void) | null = null;
    void events.updateProgress.listen(({ payload }) => {
      setState((s) => (s.kind === "downloading" ? { ...s, done: payload.done, total: payload.total } : s));
    }).then((u) => { if (alive) unlisten = u; else u(); });
    return () => { alive = false; unlisten?.(); };
  }, []);

  const install = useCallback(() => {
    const s = current.current;
    if (s.kind !== "available") return;
    setState({ kind: "downloading", info: s.info, done: 0, total: null });
    commands.updateInstall().catch((e: unknown) => setState({ kind: "available", info: s.info, error: message(e) }));
  }, []);

  const show = useCallback(() => setOpen(true), []);
  const close = useCallback(() => setOpen(false), []);
  return { state, open, show, close, install };
}
