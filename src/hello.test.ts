import { describe, expect, it } from "vitest";
import { cleanName } from "./hello";

describe("cleanName", () => {
  it("去掉前後空白", () => {
    expect(cleanName("  Ann  ")).toBe("Ann");
  });
  it("空的或只有空白就不送出", () => {
    expect(cleanName("")).toBeNull();
    expect(cleanName("   ")).toBeNull();
  });
});
