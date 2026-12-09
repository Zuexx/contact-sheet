import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { contentOnly, readContentPaths } from "./changes.ts";

const ROOT = resolve(__dirname, "..");
const CONTENT = readContentPaths(readFileSync(resolve(ROOT, ".github/content-paths"), "utf8"));

function codeOutput(changed: string[]): string {
  return execFileSync("node", [resolve(__dirname, "changes.ts")], {
    cwd: ROOT,
    encoding: "utf8",
    input: changed.join("\n"),
  });
}

describe("contentOnly", () => {
  it("只動照片和文章算純內容", () => {
    expect(
      contentOnly(
        [
          "site/src/data/photos/20261209-120000-dsc0001.json",
          "site/public/photos/20261209-120000-dsc0001/640.webp",
          "site/src/content/posts/first.md",
        ],
        CONTENT,
      ),
    ).toBe(true);
  });

  it("混到程式就不是", () => {
    expect(contentOnly(["site/src/content/posts/first.md", "src/App.tsx"], CONTENT)).toBe(false);
  });

  it("沒有改動的檔案時不算純內容，照常跑完整檢查", () => {
    expect(contentOnly([], CONTENT)).toBe(false);
  });

  it("名稱開頭相同的別的資料夾不算", () => {
    expect(contentOnly(["site/src/data/photos-old/a.json"], CONTENT)).toBe(false);
    expect(contentOnly(["site/src/data/photos"], CONTENT)).toBe(false);
  });

  it("git 加了引號的路徑不算，寧可多跑檢查", () => {
    expect(contentOnly(['"site/src/content/posts/\\346\\235\\261.md"'], CONTENT)).toBe(false);
  });
});

describe("readContentPaths", () => {
  it("一行一個路徑，略過空行和結尾斜線", () => {
    expect(readContentPaths("a/b\n\nc/d/\n")).toEqual(["a/b", "c/d"]);
  });

  it("content-paths 就是照片 JSON、照片圖檔、文章三個資料夾", () => {
    expect(CONTENT).toEqual(["site/src/data/photos", "site/public/photos", "site/src/content/posts"]);
  });
});

describe("CLI", () => {
  it("從 stdin 讀改動的檔案，印出給 GITHUB_OUTPUT 的 code=", () => {
    expect(codeOutput(["site/src/content/posts/first.md"])).toBe("code=false\n");
    expect(codeOutput(["site/src/content/posts/first.md", "package.json"])).toBe("code=true\n");
    expect(codeOutput([])).toBe("code=true\n");
  });
});
