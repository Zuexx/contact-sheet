import { getCollection, type CollectionEntry } from 'astro:content';
import { getPhoto, camera, type Photo } from './photos';

export type Post = CollectionEntry<'posts'>;

export async function getPosts(): Promise<Post[]> {
  const all = await getCollection('posts', (p) => import.meta.env.DEV || !p.data.draft);
  return all.sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
}

/** 內文裡 ![](photo:id) 引用的照片 id，依出現順序 */
export const inlineIds = (post: Post) => [...(post.body ?? '').matchAll(/\]\(photo:([\w-]+)\)/g)].map((m) => m[1]);

export function postPhotos(post: Post): Photo[] {
  const ids = [...new Set([...inlineIds(post), ...post.data.photos])];
  return ids.map(getPhoto);
}

export function coverOf(post: Post): Photo | undefined {
  if (post.data.cover) return getPhoto(post.data.cover);
  return postPhotos(post)[0];
}

export const camerasOf = (post: Post) => [...new Set(postPhotos(post).map((p) => camera(p).name))];
