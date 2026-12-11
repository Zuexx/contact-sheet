import { bodyOf } from "./postEdit";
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
