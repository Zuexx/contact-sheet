import { describe, expect, it } from "vitest";
import { defaultSlug, isSlug, MAX_SLUG_LENGTH, slugProblem } from "./postSlug";

describe("isSlug：網址只接受小寫英數和 -", () => {
  it.each(["2026-12-10", "a", "first-roll", "x1-2-3"])("接受 %j", (s) => expect(isSlug(s)).toBe(true));
  it.each(["", "A", "First", "a b", "第一捲", "-a", "a-", "a--b", "a_b", "a.b", "../x", "a/b", ".x", "é"])("不接受 %j", (s) =>
    expect(isSlug(s)).toBe(false),
  );
  it("最長 200 字元，和後端 MAX_SLUG_LEN 一樣", () => {
    expect(MAX_SLUG_LENGTH).toBe(200);
    expect(isSlug("a".repeat(200))).toBe(true);
    expect(isSlug("a".repeat(201))).toBe(false);
  });
});

describe("defaultSlug：新文章的網址是日期", () => {
  it("當天沒有", () => expect(defaultSlug("2026-12-10", new Set(["2026-12-09"]))).toBe("2026-12-10"));
  it("已有當天", () => expect(defaultSlug("2026-12-10", new Set(["2026-12-10"]))).toBe("2026-12-10-2"));
  it("已有到 -3", () => expect(defaultSlug("2026-12-10", new Set(["2026-12-10", "2026-12-10-2", "2026-12-10-3"]))).toBe("2026-12-10-4"));
  it("中間空了一個就用它", () => expect(defaultSlug("2026-12-10", new Set(["2026-12-10", "2026-12-10-3"]))).toBe("2026-12-10-2"));
});

describe("slugProblem", () => {
  const taken = new Set(["first-roll"]);
  it("沒問題", () => expect(slugProblem("second-roll", taken, false)).toBeNull());
  it("重複", () => expect(slugProblem("first-roll", taken, false)).toBe("taken"));
  it.each(["Second", "a b", "第二捲", "-a", "a-", "a--b", ""])("不合規則 %j", (s) => expect(slugProblem(s, taken, false)).toBe("invalid"));
  it("已發布就鎖住，不管新網址合不合法", () => {
    expect(slugProblem("second-roll", taken, true)).toBe("locked");
    expect(slugProblem("Bad", taken, true)).toBe("locked");
  });
});
