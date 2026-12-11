import { bodyOf, entryOf } from "./postEdit";
import type { PostFile } from "./ipc/bindings";
import { parsePost } from "./postFile";

const INLINE = /\]\(\s*photo:([\w-]+)(?=[\s)])/g;

export function inlinePhotos(body: string): string[] {
  return [...new Set([...body.matchAll(INLINE)].map((m) => m[1]))];
}

export function photosOf(text: string): string[] {
  const parsed = parsePost(text);
  const fields = parsed.ok ? parsed.post.fields : null;
  const all = [fields?.cover ?? "", ...inlinePhotos(bodyOf(text)), ...(fields?.photos ?? [])].filter((id) => id !== "");
  return [...new Set(all)];
}

const joinsId = (c: string | undefined) => c !== undefined && /[A-Za-z0-9_-]/.test(c);

export function mentions(text: string, id: string): boolean {
  if (id === "") return false;
  for (let at = text.indexOf(id); at !== -1; at = text.indexOf(id, at + 1)) {
    if (!joinsId(text[at - 1]) && !joinsId(text[at + id.length])) return true;
  }
  return false;
}

export function usedIn<T extends { text: string }>(posts: readonly T[], id: string): T[] {
  return posts.filter((p) => mentions(p.text, id));
}

export interface PostUse { name: string; title: string }

export interface PostUses {
  posts: readonly PostUse[];
  open(name: string): void;
}

export function usesOf(posts: readonly PostFile[], id: string): PostUse[] {
  return usedIn(posts, id).map((p) => ({ name: p.name, title: entryOf(p).title }));
}
