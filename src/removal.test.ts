import { describe, expect, it } from "vitest";
import { nextAfterRemoval, removalError } from "./removal";

describe("removalError：把 remove_photo 丟出來的值變成畫面要的形狀", () => {
  it("被文章用到", () => {
    expect(removalError({ kind: "Blocked", posts: ["2026/hello.md", "trip.md"] })).toEqual({ kind: "Blocked", posts: ["2026/hello.md", "trip.md"] });
  });
  it("其他失敗", () => {
    expect(removalError({ kind: "Failed", message: "permission denied" })).toEqual({ kind: "Failed", message: "permission denied" });
  });
  it("看不懂的值當成失敗，訊息照原樣", () => {
    expect(removalError("boom")).toEqual({ kind: "Failed", message: "boom" });
    expect(removalError(new Error("bad"))).toEqual({ kind: "Failed", message: "bad" });
    expect(removalError({ kind: "Blocked", posts: [1] })).toEqual({ kind: "Failed", message: "[object Object]" });
  });
});

describe("nextAfterRemoval：移除後停在哪一張", () => {
  const order = ["a", "b", "c"];
  it("下一張", () => expect(nextAfterRemoval(order, "b")).toBe("c"));
  it("最後一張就停在前一張", () => expect(nextAfterRemoval(order, "c")).toBe("b"));
  it("只剩一張就沒有", () => expect(nextAfterRemoval(["a"], "a")).toBeNull());
  it("找不到就第一張", () => expect(nextAfterRemoval(order, "x")).toBe("a"));
});
