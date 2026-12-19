import type { Change } from "./ipc/bindings";
import { tr } from "./i18n";

export interface Tally { added: number; replaced: number; captions: number; removed: number; postsAdded: number; postsUpdated: number; postsRemoved: number; series: boolean }

const PHOTO_ID = "([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})";
const DATA = new RegExp(`^site/src/data/photos/${PHOTO_ID}\\.json$`);
const IMAGE = new RegExp(`^site/public/photos/${PHOTO_ID}/`);
const POSTS = "site/src/content/posts/";
const SERIES = "site/src/data/series.json";

interface PerPhoto { json?: Change["kind"]; images: boolean }

export function tally(changes: readonly Change[]): Tally {
  const photos = new Map<string, PerPhoto>();
  const entry = (id: string) => {
    const found = photos.get(id);
    if (found !== undefined) return found;
    const fresh: PerPhoto = { images: false };
    photos.set(id, fresh);
    return fresh;
  };
  const posts = new Map<string, Change["kind"]>();
  let series = false;
  for (const c of changes) {
    const data = DATA.exec(c.path);
    const image = IMAGE.exec(c.path);
    if (data) entry(data[1]).json = c.kind;
    else if (image && c.kind !== "Deleted") entry(image[1]).images = true;
    else if (c.path.startsWith(POSTS)) posts.set(c.path, c.kind);
    else if (c.path === SERIES) series = true;
  }
  const kinds = [...posts.values()];
  const t: Tally = {
    added: 0, replaced: 0, captions: 0, removed: 0,
    postsAdded: kinds.filter((k) => k === "Added").length,
    postsUpdated: kinds.filter((k) => k === "Modified").length,
    postsRemoved: kinds.filter((k) => k === "Deleted").length,
    series,
  };
  for (const p of photos.values()) {
    if (p.json === "Added") t.added++;
    else if (p.json === "Deleted") t.removed++;
    else if (p.images) t.replaced++;
    else if (p.json === "Modified") t.captions++;
  }
  return t;
}

export function pendingCount(t: Tally): number {
  return t.added + t.replaced + t.captions + t.removed + t.postsAdded + t.postsUpdated + t.postsRemoved + (t.series ? 1 : 0);
}

export function commitMessage(t: Tally): string {
  const parts = [
    t.added > 0 ? tr("新增 {n} 張照片", { n: t.added }) : null,
    t.replaced > 0 ? tr("取代 {n} 張照片", { n: t.replaced }) : null,
    t.captions > 0 ? tr("更新 {n} 則說明", { n: t.captions }) : null,
    t.removed > 0 ? tr("移除 {n} 張照片", { n: t.removed }) : null,
    t.postsAdded > 0 ? tr("新增 {n} 篇文章", { n: t.postsAdded }) : null,
    t.postsUpdated > 0 ? tr("更新 {n} 篇文章", { n: t.postsUpdated }) : null,
    t.postsRemoved > 0 ? tr("刪除 {n} 篇文章", { n: t.postsRemoved }) : null,
    t.series ? tr("更新主題") : null,
  ].filter((p): p is string => p !== null);
  if (parts.length === 0) return tr("更新網站內容");
  const text = parts.join(tr("、"));
  return text.charAt(0).toUpperCase() + text.slice(1);
}
