/// <reference types="node" />
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const importsOf = (file: string) =>
  [...readFileSync(file, "utf8").matchAll(/^import\s+(?:[^"']*\sfrom\s+)?["']([^"']+)["']/gm)].map((m) => m[1]);

describe("介面語言要在其他模組翻字之前決定", () => {
  it("main.tsx 第一個 import localeInit", () => {
    expect(importsOf("src/main.tsx")[0]).toBe("./localeInit");
  });
  it("localeInit 只 import i18n 和 ipc（不會在載入時呼叫 tr 的模組）", () => {
    expect(importsOf("src/localeInit.ts").filter((m) => m !== "./i18n" && !m.startsWith("./ipc/"))).toEqual([]);
  });
});
