import { describe, expect, it } from "vitest";
import { bodyOf, entryOf, newestPosts, postError, withBody, withFields } from "./postEdit";
import { emptyFields, parsePost } from "./postFile";

const post = (name: string, text: string) => ({ name, text, version: "v", published: false });

describe("文字框和整份檔案", () => {
  it("文字框不顯示結尾 --- 後面的那個換行，寫回時補回去", () => {
    const text = "---\ntitle: a\n---\nhello\n";
    expect(bodyOf(text)).toBe("hello\n");
    expect(withBody(text, "bye\n")).toBe("---\ntitle: a\n---\nbye\n");
  });

  it("CRLF 的換行也一樣", () => {
    const text = "---\r\ntitle: a\r\n---\r\nhello";
    expect(bodyOf(text)).toBe("hello");
    expect(withBody(text, "x")).toBe("---\r\ntitle: a\r\n---\r\nx");
  });

  it("只改內文時 frontmatter 一個字都不動（含註解和手寫格式）", () => {
    const text = "---\ntitle:   'a'  # 手寫\ndate: 2026-12-05\n---\n\nbody";
    expect(withBody(text, bodyOf(text))).toBe(text);
    expect(withBody(text, "\nnew")).toBe("---\ntitle:   'a'  # 手寫\ndate: 2026-12-05\n---\n\nnew");
  });

  it("frontmatter 讀不了時也能改內文，frontmatter 原樣寫回", () => {
    const text = "---\ntitle: [oops\n---\nbody";
    expect(parsePost(text).ok).toBe(false);
    expect(bodyOf(text)).toBe("body");
    expect(withBody(text, "fixed")).toBe("---\ntitle: [oops\n---\nfixed");
    expect(withFields(text, emptyFields())).toBeNull();
  });

  it("沒有 frontmatter 的檔案整份都是內文", () => {
    expect(bodyOf("\nplain")).toBe("\nplain");
    expect(withBody("plain", "x")).toBe("x");
  });

  it("改表單只動 frontmatter，內文不變", () => {
    const text = "---\ntitle: a\n---\nbody --- 還有\n";
    const next = withFields(text, { ...emptyFields(), title: "b", draft: true });
    expect(next).toBe("---\ntitle: b\ndraft: true\n---\nbody --- 還有\n");
  });
});

describe("文章列表", () => {
  it("依日期新到舊，沒有日期或讀不懂的放最後", () => {
    const list = newestPosts([
      post("old", "---\ntitle: old\ndate: 2026-12-01T10:00+08:00\n---\n"),
      post("none", "---\ntitle: none\n---\n"),
      post("new", "---\ntitle: new\ndate: 2026-12-10T10:00+08:00\n---\n"),
      post("tokyo", "---\ntitle: tokyo\ndate: 2026-12-10T10:30+09:00\n---\n"),
    ]);
    expect(list.map((p) => p.name)).toEqual(["new", "tokyo", "old", "none"]);
  });

  it("草稿、標題、讀不了的 frontmatter", () => {
    expect(entryOf(post("a", "---\ntitle: 稜線\ndraft: true\n---\n"))).toMatchObject({ title: "稜線", draft: true, broken: false });
    expect(entryOf(post("b", "---\ntitle: [x\n---\n"))).toMatchObject({ title: "", draft: false, broken: true });
  });
});

describe("postError", () => {
  it("後端的錯誤原樣，其他東西變成 Failed", () => {
    expect(postError({ kind: "Conflict", text: "t", version: "v" })).toEqual({ kind: "Conflict", text: "t", version: "v" });
    expect(postError({ kind: "Locked" })).toEqual({ kind: "Locked" });
    expect(postError(new Error("boom"))).toEqual({ kind: "Failed", message: "boom" });
    expect(postError("boom")).toEqual({ kind: "Failed", message: "boom" });
    expect(postError({ kind: "Conflict" })).toEqual({ kind: "Failed", message: "[object Object]" });
  });
});
