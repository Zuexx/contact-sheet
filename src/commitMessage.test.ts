import { afterEach, describe, expect, it } from "vitest";
import type { Change } from "./ipc/bindings";
import { setLocale } from "./i18n";
import { commitMessage, pendingCount, tally } from "./commitMessage";

const json = (id: string, kind: Change["kind"]): Change => ({ path: `site/src/data/photos/${id}.json`, kind });
const image = (id: string, size: number, kind: Change["kind"]): Change => ({ path: `site/public/photos/${id}/${size}.webp`, kind });
const post = (name: string, kind: Change["kind"]): Change => ({ path: `site/src/content/posts/${name}`, kind });

const A = "3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47";
const B = "0b7c4d2a-1e3f-4a5b-9c6d-7e8f9a0b1c2d";
const C = "5d6e7f80-91a2-4b3c-8d4e-5f60718293a4";
const D = "a1b2c3d4-e5f6-4789-8abc-def012345678";

afterEach(() => setLocale("zh"));

describe("tally", () => {
  it("JSON 新增＝新增照片（圖片一起新增不重複算）", () => {
    expect(tally([json(A, "Added"), image(A, 640, "Added"), image(A, 1280, "Added")])).toEqual({ added: 1, replaced: 0, captions: 0, removed: 0, postsAdded: 0, postsUpdated: 0, postsRemoved: 0 });
  });
  it("圖片改了＝取代（JSON 也改了照樣算取代，不算說明）", () => {
    expect(tally([json(A, "Modified"), image(A, 640, "Modified"), image(A, 2048, "Modified")])).toEqual({ added: 0, replaced: 1, captions: 0, removed: 0, postsAdded: 0, postsUpdated: 0, postsRemoved: 0 });
  });
  it("只有 JSON 改了＝更新說明", () => {
    expect(tally([json(A, "Modified"), json(B, "Modified")])).toEqual({ added: 0, replaced: 0, captions: 2, removed: 0, postsAdded: 0, postsUpdated: 0, postsRemoved: 0 });
  });
  it("JSON 刪掉＝移除", () => {
    expect(tally([json(A, "Deleted"), image(A, 640, "Deleted")])).toEqual({ added: 0, replaced: 0, captions: 0, removed: 1, postsAdded: 0, postsUpdated: 0, postsRemoved: 0 });
  });
  it("文章一個檔算一篇，分新增、更新、刪除", () => {
    expect(tally([post("a.md", "Added"), post("2026/b.md", "Modified"), post("c.md", "Modified"), post("d.md", "Deleted")])).toEqual({ added: 0, replaced: 0, captions: 0, removed: 0, postsAdded: 1, postsUpdated: 2, postsRemoved: 1 });
  });
  it("混在一起", () => {
    const changes = [json(A, "Added"), image(A, 640, "Added"), json(B, "Modified"), image(C, 640, "Modified"), json(C, "Modified"), json(D, "Deleted"), post("a.md", "Modified")];
    expect(tally(changes)).toEqual({ added: 1, replaced: 1, captions: 1, removed: 1, postsAdded: 0, postsUpdated: 1, postsRemoved: 0 });
  });
  it("不是照片 id 的檔案不算", () => {
    expect(tally([{ path: "site/src/data/photos/.gitkeep", kind: "Added" }])).toEqual({ added: 0, replaced: 0, captions: 0, removed: 0, postsAdded: 0, postsUpdated: 0, postsRemoved: 0 });
    expect(tally([json(A.toUpperCase(), "Added"), json("20261130-164210-a", "Added"), image("20261130-164210-a", 640, "Added")])).toEqual({ added: 0, replaced: 0, captions: 0, removed: 0, postsAdded: 0, postsUpdated: 0, postsRemoved: 0 });
  });
});

describe("pendingCount：發布鍵上的數字", () => {
  it("每一類加起來", () => {
    expect(pendingCount({ added: 3, replaced: 1, captions: 2, removed: 1, postsAdded: 1, postsUpdated: 2, postsRemoved: 1 })).toBe(11);
  });
});

describe("commitMessage", () => {
  it("中文照規格的例子", () => {
    expect(commitMessage({ added: 3, replaced: 0, captions: 2, removed: 1, postsAdded: 0, postsUpdated: 0, postsRemoved: 0 })).toBe("新增 3 張照片、更新 2 則說明、移除 1 張照片");
  });
  it("中文全部種類", () => {
    expect(commitMessage({ added: 1, replaced: 2, captions: 3, removed: 4, postsAdded: 5, postsUpdated: 6, postsRemoved: 7 })).toBe("新增 1 張照片、取代 2 張照片、更新 3 則說明、移除 4 張照片、新增 5 篇文章、更新 6 篇文章、刪除 7 篇文章");
  });
  it("英文：單複數、開頭大寫", () => {
    setLocale("en");
    expect(commitMessage({ added: 1, replaced: 0, captions: 2, removed: 0, postsAdded: 1, postsUpdated: 1, postsRemoved: 2 })).toBe("Add 1 photo, update 2 captions, add 1 post, update 1 post, delete 2 posts");
  });
  it("只有文章：新增一篇就說新增", () => {
    expect(commitMessage(tally([post("a.md", "Added")]))).toBe("新增 1 篇文章");
  });
  it("沒有分類得到的改動", () => {
    expect(commitMessage({ added: 0, replaced: 0, captions: 0, removed: 0, postsAdded: 0, postsUpdated: 0, postsRemoved: 0 })).toBe("更新網站內容");
  });
});
