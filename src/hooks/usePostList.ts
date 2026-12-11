import { useCallback, useEffect, useState } from "react";
import { commands, type PostFile } from "../ipc/bindings";

export interface PostList {
  posts: PostFile[];
  nested: PostFile[];
  unreadable: string[];
  error: string | null;
  refresh(): Promise<void>;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function usePostList(ready: boolean, repo: string | null): PostList {
  const [posts, setPosts] = useState<PostFile[]>([]);
  const [nested, setNested] = useState<PostFile[]>([]);
  const [unreadable, setUnreadable] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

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

  useEffect(() => {
    if (!ready) return;
    void refresh();
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [ready, repo, refresh]);

  return { posts, nested, unreadable, error, refresh };
}
