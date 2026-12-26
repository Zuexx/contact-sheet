import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { tr } from "../i18n";
import { commands, type PostError, type PostFile } from "../ipc/bindings";
import { postError } from "../postEdit";
import { POST_SAVE_DELAY_MS, reduce, request, type Editor, type SaveEvent, type Status } from "../postSave";
import { defaultSlug } from "../postSlug";

export interface PostEvents {
  saved(file: PostFile): void;
  renamed(from: string, to: string): void;
  taken(): ReadonlySet<string>;
}

export interface PostEditorApi {
  state: Editor | null;
  open(next: Editor | null): void;
  edit(text: string): void;
  flush(): Promise<Status | null>;
  useFile(): void;
  useMine(): void;
  recreate(): void;
  reload(file: PostFile): void;
  rename(to: string): Promise<PostError | null>;
  remove(): Promise<PostError | null>;
}

export function usePostEditor(events: PostEvents): PostEditorApi {
  const store = useRef<Editor | null>(null);
  const [state, setState] = useState<Editor | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const on = useRef(events);
  useEffect(() => { on.current = events; });

  const retry = useRef<{ root: string; tried: Set<string> } | null>(null);

  const replace = useCallback((next: Editor | null) => {
    store.current = next;
    setState(next);
  }, []);

  const open = useCallback((next: Editor | null) => {
    retry.current = null;
    flushSync(() => replace(next));
  }, [replace]);

  const freeSlug = useCallback((failed: string): string => {
    const r = retry.current ?? { root: failed, tried: new Set<string>() };
    retry.current = r;
    r.tried.add(failed);
    return defaultSlug(r.root, new Set([...on.current.taken(), ...r.tried]));
  }, []);

  const send = useCallback((e: SaveEvent) => {
    if (store.current !== null) replace(reduce(store.current, e));
  }, [replace]);

  const enqueue = useCallback(<T,>(job: () => Promise<T>): Promise<T> => {
    const run = queue.current.then(job);
    queue.current = run.catch(() => undefined);
    return run;
  }, []);

  const failedOn = useCallback((err: PostError, slug: string) => {
    switch (err.kind) {
      case "Conflict": send({ type: "conflict", text: err.text, version: err.version }); break;
      case "Unreadable": send({ type: "unreadable" }); break;
      case "NotFound": send({ type: "gone" }); break;
      case "Exists": send({ type: "taken", slug: freeSlug(slug) }); break;
      case "Failed": send({ type: "failed", message: err.message }); break;
      case "Invalid": send({ type: "failed", message: tr("網址不合規則") }); break;
      case "Locked": send({ type: "failed", message: tr("這篇已經發布，網址不能改") }); break;
    }
  }, [send, freeSlug]);

  const perform = useCallback(async () => {
    const s = store.current;
    const req = s === null ? null : request(s);
    if (s === null || req === null) return;
    try {
      const name = req.kind === "create" ? req.slug : req.name;
      const version = req.kind === "create"
        ? await commands.createPost(req.slug, req.text)
        : await commands.savePost(req.name, req.text, req.base);
      send({ type: "saved", name, version });
      on.current.saved({ name, text: req.text, version, published: s.published, encoding: null });
    } catch (thrown) {
      failedOn(postError(thrown), req.kind === "create" ? req.slug : req.name);
    }
  }, [send, failedOn]);

  const saveIfDirty = useCallback(async () => {
    if (store.current?.status !== "dirty") return;
    send({ type: "start" });
    await perform();
  }, [send, perform]);

  const flush = useCallback((): Promise<Status | null> => {
    clearTimeout(timer.current);
    return enqueue(async () => {
      await saveIfDirty();
      return store.current?.status ?? null;
    });
  }, [enqueue, saveIfDirty]);

  useEffect(() => {
    if (state?.status !== "dirty" || state.held) return;
    timer.current = setTimeout(() => void enqueue(saveIfDirty), POST_SAVE_DELAY_MS);
    return () => clearTimeout(timer.current);
  }, [state, enqueue, saveIfDirty]);

  useEffect(() => {
    const leave = () => void flush();
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, [flush]);

  const edit = useCallback((text: string) => send({ type: "edit", text }), [send]);
  const useFile = useCallback(() => send({ type: "useFile" }), [send]);
  const resolveWith = useCallback((e: SaveEvent) => {
    send(e);
    void enqueue(perform);
  }, [send, enqueue, perform]);
  const useMine = useCallback(() => resolveWith({ type: "useMine" }), [resolveWith]);
  const recreate = useCallback(() => resolveWith({ type: "recreate" }), [resolveWith]);
  const reload = useCallback((file: PostFile) => flushSync(() => send({ type: "loaded", file })), [send]);

  const rename = useCallback((to: string): Promise<PostError | null> => {
    clearTimeout(timer.current);
    return enqueue(async () => {
      await saveIfDirty();
      const s = store.current;
      if (s === null || s.status !== "clean" || s.slug === to) return null;
      if (s.name === null) {
        retry.current = null;
        send({ type: "renamed", name: to });
        return null;
      }
      if (s.base === null) return null;
      try {
        await commands.renamePost(s.name, to, s.base);
        send({ type: "renamed", name: to });
        on.current.renamed(s.name, to);
        return null;
      } catch (thrown) {
        const err = postError(thrown);
        if (err.kind === "Conflict" || err.kind === "Unreadable" || err.kind === "NotFound") failedOn(err, s.name);
        return err;
      }
    });
  }, [enqueue, saveIfDirty, send, failedOn]);

  const remove = useCallback((): Promise<PostError | null> => {
    clearTimeout(timer.current);
    return enqueue(async () => {
      const name = store.current?.name ?? null;
      if (name === null) return null;
      try {
        await commands.deletePost(name);
        return null;
      } catch (thrown) {
        return postError(thrown);
      }
    });
  }, [enqueue]);

  return { state, open, edit, flush, useFile, useMine, recreate, reload, rename, remove };
}
