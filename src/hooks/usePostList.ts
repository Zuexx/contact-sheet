import { useCallback, useEffect, useState } from "react";
import { commands, type PostFile } from "../ipc/bindings";
import { tr } from "../i18n";
import { dateFix } from "../postCheck";
import { postError } from "../postEdit";

export interface PostList {
  posts: PostFile[];
  nested: PostFile[];
  unreadable: string[];
  error: string | null;
  edits: number;
  fixError: string | null;
  refresh(): Promise<void>;
  fixDate(file: PostFile): Promise<void>;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function usePostList(ready: boolean, repo: string | null, onSaved: () => void): PostList {
  const [posts, setPosts] = useState<PostFile[]>([]);
  const [nested, setNested] = useState<PostFile[]>([]);
  const [unreadable, setUnreadable] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [edits, setEdits] = useState(0);
  const [fixError, setFixError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await commands.listPosts();
      setPosts(list.posts);
      setNested(list.nested);
      setUnreadable(list.unreadable);
      setError(null);
    } catch (e) {
      setError(message(e));
    }
  }, []);

  const fixDate = useCallback(async (file: PostFile) => {
    const fix = dateFix(file);
    if (fix === null) return;
    try {
      await commands.savePost(file.name, fix.text, file.version);
      setFixError(null);
    } catch (e) {
      const failed = postError(e);
      setFixError(failed.kind === "Conflict"
        ? tr("{post} 在 app 外被改過，重讀後再試一次", { post: file.name })
        : tr("沒能改 {post} 的日期：{error}", { post: file.name, error: failed.kind === "Failed" ? failed.message : failed.kind }));
    }
    setEdits((n) => n + 1);
    onSaved();
    await refresh();
  }, [refresh, onSaved]);

  useEffect(() => {
    if (!ready) return;
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [ready, repo, refresh]);

  return { posts, nested, unreadable, error, edits, fixError, refresh, fixDate };
}
