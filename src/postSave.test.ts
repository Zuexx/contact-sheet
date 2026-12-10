import { describe, expect, it } from "vitest";
import { canReload, fresh, opened, reduce, request, type Editor, type SaveEvent } from "./postSave";

const file = { name: "ridge", text: "---\ntitle: a\n---\nbody\n", version: "v1", published: false, encoding: null };
const run = (s: Editor, ...events: SaveEvent[]) => events.reduce(reduce, s);
const typed = (s: Editor, text: string) => reduce(s, { type: "edit", text });

describe("別的編碼", () => {
  const big5 = { ...file, encoding: "Big5" };

  it("打開時記下原本的編碼，存過之後就是 UTF-8", () => {
    expect(opened(big5).encoding).toBe("Big5");
    const s = run(typed(opened(big5), "x"), { type: "start" }, { type: "saved", name: "ridge", version: "v2" });
    expect(s.encoding).toBeNull();
  });

  it("重讀時跟著檔案現在的編碼", () => {
    expect(reduce(opened(file), { type: "loaded", file: { ...big5, version: "v3" } }).encoding).toBe("Big5");
    expect(reduce(opened(big5), { type: "loaded", file: { ...file, version: "v3" } }).encoding).toBeNull();
  });

  it("新文章沒有原本的編碼", () => {
    expect(fresh("x", "t").encoding).toBeNull();
  });
});

describe("postSave", () => {
  it("clean：打字 → dirty", () => {
    const s = typed(opened(file), "x");
    expect(s.status).toBe("dirty");
    expect(s.text).toBe("x");
  });

  it("dirty：時間到 → saving，帶上次的 version", () => {
    const s = run(typed(opened(file), "x"), { type: "start" });
    expect(s.status).toBe("saving");
    expect(request(s)).toEqual({ kind: "save", name: "ridge", text: "x", base: "v1" });
  });

  it("saving：成功 → clean，記下新 version", () => {
    const s = run(typed(opened(file), "x"), { type: "start" }, { type: "saved", name: "ridge", version: "v2" });
    expect(s.status).toBe("clean");
    expect(s.base).toBe("v2");
    expect(request(s)).toBeNull();
  });

  it("saving 中又打字，存完要再存一次", () => {
    let s = run(typed(opened(file), "x"), { type: "start" });
    s = typed(s, "xy");
    expect(s.status).toBe("saving");
    s = reduce(s, { type: "saved", name: "ridge", version: "v2" });
    expect(s.status).toBe("dirty");
    s = reduce(s, { type: "start" });
    expect(request(s)).toEqual({ kind: "save", name: "ridge", text: "xy", base: "v2" });
  });

  it("saving：Conflict → conflict，app 的內容留著，記下檔案的版本", () => {
    const s = run(typed(opened(file), "mine"), { type: "start" }, { type: "conflict", text: "theirs", version: "v9" });
    expect(s.status).toBe("conflict");
    expect(s.text).toBe("mine");
    expect(s.theirs).toEqual({ text: "theirs", version: "v9" });
  });

  it("conflict 時打字不會觸發存檔", () => {
    let s = run(typed(opened(file), "mine"), { type: "start" }, { type: "conflict", text: "theirs", version: "v9" });
    s = typed(s, "mine2");
    expect(s.status).toBe("conflict");
    expect(s.text).toBe("mine2");
    expect(reduce(s, { type: "start" })).toBe(s);
    expect(request(s)).toBeNull();
  });

  it("saving：其他錯誤 → dirty＋錯誤訊息，等下次打字才再試", () => {
    let s = run(typed(opened(file), "x"), { type: "start" }, { type: "failed", message: "disk full" });
    expect(s.status).toBe("dirty");
    expect(s.error).toBe("disk full");
    expect(s.held).toBe(true);
    s = typed(s, "xy");
    expect(s.held).toBe(false);
    expect(s.error).toBe("disk full");
    s = run(s, { type: "start" }, { type: "saved", name: "ridge", version: "v2" });
    expect(s.error).toBeNull();
  });

  it("conflict：用檔案裡的版本 → clean，換成檔案內容", () => {
    const s = run(typed(opened(file), "mine"), { type: "start" }, { type: "conflict", text: "theirs", version: "v9" }, { type: "useFile" });
    expect(s.status).toBe("clean");
    expect(s.text).toBe("theirs");
    expect(s.base).toBe("v9");
    expect(s.theirs).toBeNull();
  });

  it("conflict：用 app 裡的版本 → saving，base 換成檔案現在的 version", () => {
    const s = run(typed(opened(file), "mine"), { type: "start" }, { type: "conflict", text: "theirs", version: "v9" }, { type: "useMine" });
    expect(s.status).toBe("saving");
    expect(request(s)).toEqual({ kind: "save", name: "ridge", text: "mine", base: "v9" });
  });

  it("clean 才重讀；重讀換成檔案現在的內容", () => {
    const outside = { ...file, text: "changed", version: "v5", published: true };
    const s = reduce(opened(file), { type: "loaded", file: outside });
    expect(canReload(opened(file))).toBe(true);
    expect(s.text).toBe("changed");
    expect(s.base).toBe("v5");
    expect(s.published).toBe(true);
    expect(s.status).toBe("clean");
  });

  it("dirty、saving、conflict 時不重讀", () => {
    const outside = { ...file, text: "changed", version: "v5" };
    const dirty = typed(opened(file), "x");
    const saving = reduce(dirty, { type: "start" });
    const conflict = reduce(saving, { type: "conflict", text: "t", version: "v9" });
    for (const s of [dirty, saving, conflict]) {
      expect(canReload(s)).toBe(false);
      expect(reduce(s, { type: "loaded", file: outside })).toBe(s);
    }
  });

  it("新文章：沒打字不存；打字後第一次存是 create", () => {
    const s = fresh("2026-12-10", "---\ndraft: true\n---\n");
    expect(s.status).toBe("clean");
    expect(request(reduce(s, { type: "start" }))).toBeNull();
    const t = run(typed(s, "---\ndraft: true\n---\nhi"), { type: "start" });
    expect(request(t)).toEqual({ kind: "create", slug: "2026-12-10", text: "---\ndraft: true\n---\nhi" });
    const done = reduce(t, { type: "saved", name: "2026-12-10", version: "v1" });
    expect(done.name).toBe("2026-12-10");
    expect(done.status).toBe("clean");
  });

  it("新文章的網址被別人先用了：換下一個網址再存", () => {
    const s = run(typed(fresh("2026-12-10", ""), "hi"), { type: "start" }, { type: "taken", slug: "2026-12-10-2" });
    expect(s.status).toBe("dirty");
    expect(s.held).toBe(false);
    expect(request(reduce(s, { type: "start" }))).toEqual({ kind: "create", slug: "2026-12-10-2", text: "hi" });
  });

  it("檔案不是 UTF-8：停止自動存，打字也不存", () => {
    let s = run(typed(opened(file), "x"), { type: "start" }, { type: "unreadable" });
    expect(s.status).toBe("unreadable");
    s = typed(s, "xy");
    expect(s.status).toBe("unreadable");
    expect(request(reduce(s, { type: "start" }))).toBeNull();
  });

  it("不是 UTF-8 的檔案修好後重讀 → 讓 user 選版本，不直接蓋掉 app 的內容", () => {
    const s = run(typed(opened(file), "mine"), { type: "start" }, { type: "unreadable" }, { type: "loaded", file: { ...file, text: "fixed", version: "v7" } });
    expect(s.status).toBe("conflict");
    expect(s.text).toBe("mine");
    expect(s.theirs).toEqual({ text: "fixed", version: "v7" });
  });

  it("檔案在 app 外被刪掉：停止自動存；重新建立就用原本的網址 create", () => {
    let s = run(typed(opened(file), "mine"), { type: "start" }, { type: "gone" });
    expect(s.status).toBe("gone");
    expect(request(reduce(typed(s, "mine2"), { type: "start" }))).toBeNull();
    s = reduce(s, { type: "recreate" });
    expect(s.status).toBe("saving");
    expect(request(s)).toEqual({ kind: "create", slug: "ridge", text: "mine" });
  });

  it("改名後記下新網址", () => {
    const s = reduce(opened(file), { type: "renamed", name: "ridge-walk" });
    expect(s.name).toBe("ridge-walk");
    expect(s.slug).toBe("ridge-walk");
    expect(request(run(typed(s, "x"), { type: "start" }))).toMatchObject({ kind: "save", name: "ridge-walk" });
  });

  it("還沒建檔的新文章改網址：只換要建的檔名", () => {
    const s = reduce(fresh("2026-12-10", ""), { type: "renamed", name: "tokyo" });
    expect(s.name).toBeNull();
    expect(request(run(typed(s, "x"), { type: "start" }))).toEqual({ kind: "create", slug: "tokyo", text: "x" });
  });
});

describe("改網址時發現檔案被改過", () => {
  it("clean 時也能進 conflict／unreadable／gone", () => {
    expect(reduce(opened(file), { type: "conflict", text: "t", version: "v9" }).status).toBe("conflict");
    expect(reduce(opened(file), { type: "unreadable" }).status).toBe("unreadable");
    expect(reduce(opened(file), { type: "gone" }).status).toBe("gone");
  });
});
