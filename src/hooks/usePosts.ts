import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { commands, type PostError, type PostFile } from "../ipc/bindings";
import { usePostEditor } from "./usePostEditor";
import { newestPosts } from "../postEdit";
import { stampDate } from "../postDate";
import { newPost, writePost } from "../postFile";
import { canReload, fresh, opened } from "../postSave";
import { defaultSlug } from "../postSlug";
import { nextAfterRemoval } from "../removal";

export interface PostJump { name: string; seq: number }

export interface PostsOptions {
  active: boolean;
  current: string | null;
  jump: PostJump | null;
  outsideEdits: number;
  onSelect(name: string | null): void;
  onFilesChanged(): void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function newPostText(now: Date): string {
  const post = newPost(now);
  return writePost(post, post.fields);
}

export function usePosts({ current, jump, outsideEdits, onSelect, onFilesChanged }: PostsOptions) {
  const [timeZone, setTimeZone] = useState("Asia/Taipei");
  useEffect(() => { commands.siteInfo().then((info) => setTimeZone(info.time_zone), () => undefined); }, []);
  const [posts, setPosts] = useState<PostFile[]>([]);
  const [unreadable, setUnreadable] = useState<string[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [session, setSession] = useState(0);
  const names = useMemo(() => new Set(posts.map((p) => p.name)), [posts]);
  const namesRef = useRef(names);
  useEffect(() => { namesRef.current = names; }, [names]);

  const editor = usePostEditor({
    saved: (file) => {
      setPosts((list) => list.some((p) => p.name === file.name) ? list.map((p) => (p.name === file.name ? { ...file, published: p.published } : p)) : [...list, file]);
      onSelect(file.name);
      onFilesChanged();
    },
    renamed: (from, to) => {
      setPosts((list) => list.map((p) => (p.name === from ? { ...p, name: to } : p)));
      onSelect(to);
      onFilesChanged();
    },
    taken: () => namesRef.current,
  });
  const { state, open, flush, reload } = editor;

  const openFile = useCallback((file: PostFile | null) => {
    const next = file === null ? null : opened(file);
    open(next);
    setSession((n) => n + 1);
    onSelect(file?.name ?? null);
    return next;
  }, [open, onSelect]);

  const refresh = useCallback(async () => {
    try {
      const list = await commands.listPosts();
      setPosts(list.posts);
      setUnreadable(list.unreadable);
      setListError(null);
      return list;
    } catch (e) {
      setListError(message(e));
      return null;
    }
  }, []);

  const first = useRef(true);
  useEffect(() => {
    if (!first.current) return;
    first.current = false;
    void refresh().then((list) => {
      const file = list?.posts.find((p) => p.name === current) ?? null;
      if (file !== null) openFile(file);
    });
  }, [refresh, current, openFile]);

  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);
  const recheck = useCallback(() => {
    const before = stateRef.current;
    void refresh().then((list) => {
      const now = stateRef.current;
      if (list === null || now === null || now.name === null || now !== before) return;
      const file = list.posts.find((p) => p.name === now.name);
      if (file !== undefined) reload(file);
      else if (canReload(now) && !list.unreadable.includes(`${now.name}.md`)) openFile(null);
    });
  }, [refresh, reload, openFile]);
  useEffect(() => {
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, [recheck]);
  const seenEdits = useRef(outsideEdits);
  useEffect(() => {
    if (seenEdits.current === outsideEdits) return;
    seenEdits.current = outsideEdits;
    recheck();
  }, [outsideEdits, recheck]);

  const ordered = useMemo(() => newestPosts(posts), [posts]);

  const switchTo = async (next: () => unknown) => {
    const status = await flush();
    if (status === null || status === "clean") await next();
  };
  const choose = (file: PostFile) => {
    if (file.name === state?.name) return;
    void switchTo(async () => {
      const shown = openFile(file);
      const list = await refresh();
      const latest = list?.posts.find((p) => p.name === file.name);
      if (latest !== undefined && stateRef.current === shown) reload(latest);
    });
  };
  const chooseRef = useRef(choose);
  useEffect(() => { chooseRef.current = choose; });
  useEffect(() => {
    if (jump === null) return;
    void refresh().then((list) => {
      const file = list?.posts.find((p) => p.name === jump.name);
      if (file !== undefined) chooseRef.current(file);
    });
  }, [jump, refresh]);

  const create = () => {
    void switchTo(() => {
      const now = new Date();
      open(fresh(defaultSlug(stampDate(now).slice(0, 10), names), newPostText(now)));
      setSession((n) => n + 1);
      onSelect(null);
    });
  };
  const remove = async (): Promise<PostError | null> => {
    const name = state?.name ?? null;
    const err = await editor.remove();
    if (err !== null) return err;
    const order = ordered.map((p) => p.name);
    const nextName = name === null ? null : nextAfterRemoval(order, name);
    const rest = posts.filter((p) => p.name !== name);
    setPosts(rest);
    openFile(nextName === null ? null : rest.find((p) => p.name === nextName) ?? null);
    if (name !== null) onFilesChanged();
    return null;
  };

  const others = useMemo(() => new Set([...names].filter((n) => n !== state?.name)), [names, state?.name]);
  const isNew = state !== null && state.name === null;

  return { timeZone, posts, ordered, unreadable, listError, session, editor, state, others, isNew, choose, create, remove };
}

export type PostsApi = ReturnType<typeof usePosts>;
