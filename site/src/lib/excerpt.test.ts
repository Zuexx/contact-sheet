import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cellMeta, excerpt } from "./excerpt.ts";

describe("excerpt", () => {
  it("uses the description when there is one", () => {
    assert.equal(excerpt("一句摘要", "內文"), "一句摘要");
  });

  it("turns the body into plain text without Markdown or HTML", () => {
    const body = "# 標題\n\n![](photo:abc)\n\n> 今天**起床**晚了，[淡水](https://x.tw)<span class=\"ink-red\">真好</span>。\n\n- 第二段 `code`\n";
    assert.equal(excerpt("", body), "標題 今天起床晚了，淡水真好。 第二段 code");
  });

  it("cuts long text and marks the cut", () => {
    const out = excerpt("", "字".repeat(200), 90);
    assert.equal(out, `${"字".repeat(90)}…`);
  });

  it("is empty when the post has no words", () => {
    assert.equal(excerpt("", "![](photo:abc)\n"), "");
  });
});

describe("cellMeta", () => {
  it("joins the date and cameras", () => {
    assert.equal(cellMeta("2008.01.20", ["X100V", "GR III"]), "2008.01.20 · X100V / GR III");
  });

  it("has no trailing dot when there are no cameras", () => {
    assert.equal(cellMeta("2008.01.20", []), "2008.01.20");
  });
});
