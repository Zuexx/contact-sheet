import { useCallback, useEffect, useRef, useState } from "react";
import { commands, type Change, type PhotoRecord_Serialize } from "../ipc/bindings";
import type { Photo } from "../library";

export type LibraryState =
  | { kind: "loading" }
  | { kind: "choose"; error: string | null }
  | { kind: "ready"; repo: string; photos: Photo[]; unpublished: ReadonlySet<string>; pending: Change[]; totalBytes: number; unreadable: string[] };

export interface LibraryApi {
  state: LibraryState;
  pick(): Promise<string | null>;
  saved(record: PhotoRecord_Serialize): void;
  reload(): Promise<void>;
  refreshPending(): Promise<void>;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function open(repo: string): Promise<LibraryState> {
  const lib = await commands.listPhotos();
  return { kind: "ready", repo, photos: lib.photos, unpublished: new Set(lib.unpublished), pending: lib.pending, totalBytes: lib.total_bytes, unreadable: lib.unreadable };
}

async function start(): Promise<LibraryState> {
  try {
    const { repo } = await commands.getSettings();
    return repo === null ? { kind: "choose", error: null } : await open(repo);
  } catch (e) {
    return { kind: "choose", error: message(e) };
  }
}

export function useLibrary(): LibraryApi {
  const [state, setState] = useState<LibraryState>({ kind: "loading" });
  const repo = useRef<string | null>(null);
  useEffect(() => {
    repo.current = state.kind === "ready" ? state.repo : null;
  }, [state]);

  useEffect(() => {
    let alive = true;
    void start().then((s) => { if (alive) setState(s); });
    return () => { alive = false; };
  }, []);

  const pick = useCallback(async (): Promise<string | null> => {
    try {
      const path = await commands.pickFolder();
      if (path === null) return null;
      const { repo } = await commands.chooseRepo(path);
      setState(await open(repo ?? path));
      return null;
    } catch (e) {
      const error = message(e);
      setState((s) => (s.kind === "ready" ? s : { kind: "choose", error }));
      return error;
    }
  }, []);

  const saved = useCallback((record: PhotoRecord_Serialize) => {
    setState((s) => s.kind !== "ready" ? s : {
      ...s,
      photos: s.photos.map((p) => (p.id === record.id ? record : p)),
      unpublished: new Set([...s.unpublished, record.id]),
    });
  }, []);

  const reload = useCallback(async () => {
    const current = repo.current;
    if (current === null) return;
    try {
      setState(await open(current));
    } catch (e) {
      setState({ kind: "choose", error: message(e) });
    }
  }, []);

  const refreshPending = useCallback(async () => {
    try {
      const pending = await commands.pendingChanges();
      setState((s) => (s.kind === "ready" ? { ...s, pending } : s));
    } catch (e) {
      console.warn(message(e));
    }
  }, []);

  return { state, pick, saved, reload, refreshPending };
}
