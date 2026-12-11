import { describe, expect, it } from "vitest";
import { bodyOf, withBody } from "./postEdit";
import { emptyFields } from "./postFile";
import { addToPrints, insertPhoto, setCover } from "./postInsert";

function caretOf(marked: string): [string, number] {
  const at = marked.indexOf("|");
  if (at < 0) throw new Error(`no caret in ${marked}`);
  return [marked.replace("|", ""), at];
}

function show({ text, caret }: { text: string; caret: number }): string {
  return `${text.slice(0, caret)}|${text.slice(caret)}`;
}

const pic = "![](photo:abc)";

describe("insertPhoto：自成一段", () => {
  it.each([
    ["空文件", "|", `${pic}\n\n|`],
    ["在文件結尾（沒有換行）", "第一段|", `第一段\n\n${pic}\n\n|`],
    ["在文件結尾（已經空一行）", "第一段\n\n|", `第一段\n\n${pic}\n\n|`],
    ["游標在行中間：插在那行之後", "今天|去海邊\n\n第二段", `今天去海邊\n\n${pic}\n\n|第二段`],
    ["游標在行尾", "第一段|\n第二段", `第一段\n\n${pic}\n\n|第二段`],
    ["游標在行首：插在那行之前", "第一段\n\n|第二段", `第一段\n\n${pic}\n\n|第二段`],
    ["文件開頭", "|第一段", `${pic}\n\n|第一段`],
    ["空行上", "第一段\n|\n第二段", `第一段\n\n${pic}\n\n|第二段`],
    ["前後已經有很多空行，收成一行", "第一段|\n\n\n\n第二段", `第一段\n\n${pic}\n\n|第二段`],
    ["只有空白的行也算空行", "第一段|\n  \n第二段", `第一段\n\n${pic}\n\n|第二段`],
    ["清單中間：插在那一項之後", "- 一|\n- 二", `- 一\n\n${pic}\n\n|- 二`],
    ["行首的縮排留著", "第一段\n|    程式碼", `第一段\n\n${pic}\n\n|    程式碼`],
  ])("%s", (_, before, after) => {
    expect(show(insertPhoto(...caretOf(before), "abc"))).toBe(after);
  });

  it("連按兩張照片，照順序排", () => {
    const first = insertPhoto("第一段", 3, "a");
    const second = insertPhoto(first.text, first.caret, "b");
    expect(second.text).toBe("第一段\n\n![](photo:a)\n\n![](photo:b)\n\n");
  });

  it("CRLF 文章：插在 LF 上，withBody 寫回 CRLF", () => {
    const file = "---\r\ntitle: t\r\n---\r\n\r\n第一段\r\n第二段\r\n";
    const body = bodyOf(file).replace(/\r\n/g, "\n");
    const made = insertPhoto(body, body.indexOf("第一段") + 3, "abc");
    expect(withBody(file, made.text)).toBe(`---\r\ntitle: t\r\n---\r\n\r\n第一段\r\n\r\n${pic}\r\n\r\n第二段\r\n`);
  });
});

describe("文末印樣、封面", () => {
  it("加到文末印樣：接在最後", () => {
    expect(addToPrints({ ...emptyFields(), photos: ["a"] }, "b").photos).toEqual(["a", "b"]);
  });
  it("已經在文末印樣就不重複加", () => {
    const fields = { ...emptyFields(), photos: ["a", "b"] };
    expect(addToPrints(fields, "a")).toBe(fields);
  });
  it("設為封面換掉舊的", () => {
    expect(setCover({ ...emptyFields(), cover: "a" }, "b").cover).toBe("b");
  });
  it("其他欄位不動", () => {
    const fields = { ...emptyFields(), title: "海", photos: ["a"], draft: true };
    expect(setCover(fields, "b")).toEqual({ ...fields, cover: "b" });
  });
});
