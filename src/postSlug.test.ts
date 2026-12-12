import { describe, expect, it } from "vitest";
import { defaultSlug, followDate, isSlug, MAX_SLUG_LENGTH, slugProblem, tidySlugInput } from "./postSlug";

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

describe("followDate：日期形狀的網址跟著日期換", () => {
  const none = new Set<string>();
  it("換到別天", () => expect(followDate("2026-12-11", "2019-05-03T10:00+08:00", none)).toBe("2019-05-03"));
  it("帶 -2 的也換", () => expect(followDate("2026-12-11-2", "2019-05-03T10:00+08:00", none)).toBe("2019-05-03"));
  it("新的那天已有文章就加號碼", () => expect(followDate("2026-12-11", "2019-05-03T10:00+08:00", new Set(["2019-05-03"]))).toBe("2019-05-03-2"));
  it("同一天只改時間：不換", () => expect(followDate("2026-12-11", "2026-12-11T23:00+08:00", none)).toBeNull());
  it("同一天的 -2 不會變回沒號碼", () => expect(followDate("2026-12-11-2", "2026-12-11T08:00+08:00", none)).toBeNull());
  it.each(["kyoto", "2026-12-11-trip", "2026-12-1"])("自己取的網址 %j 不換", (slug) => expect(followDate(slug, "2019-05-03T10:00+08:00", none)).toBeNull());
  it.each(["", "May 3"])("日期 %j 讀不出哪天：不換", (date) => expect(followDate("2026-12-11", date, none)).toBeNull());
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

describe("tidySlugInput：打字時順手修成網址能用的樣子", () => {
  it.each([
    ["First Roll", "first-roll"],
    ["tokyo_2026", "tokyo-2026"],
    ["a  b", "a-b"],
    ["Café", "café"],
    ["first-", "first-"],
    ["2026-12-10", "2026-12-10"],
  ])("%j → %j", (input, out) => expect(tidySlugInput(input)).toBe(out));
});
