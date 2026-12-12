import { describe, expect, it } from "vitest";
import { bodyOf, withBody } from "./postEdit";
import { ink, insertRule, link, linkTarget, toggleLines, wrap, type Edited, type Selection } from "./postToolbar";

function at(marked: string): [string, Selection] {
  const start = marked.indexOf("«");
  const end = marked.indexOf("»") - 1;
  if (start < 0 || end < start) throw new Error(`no selection in ${marked}`);
  return [marked.replace("«", "").replace("»", ""), { start, end }];
}

function show({ text, selection }: Edited): string {
  return `${text.slice(0, selection.start)}«${text.slice(selection.start, selection.end)}»${text.slice(selection.end)}`;
}

const span = (color: string, inner: string) => `<span class="ink-${color}">${inner}</span>`;

describe("wrap：粗體、斜體、刪除線、行內程式碼", () => {
  it.each([
    ["bold", "我«今天»去", "我**«今天»**去"],
    ["italic", "我«今天»去", "我*«今天»*去"],
    ["strike", "我«今天»去", "我~~«今天»~~去"],
    ["code", "我«今天»去", "我`«今天»`去"],
  ] as const)("%s：有選取就包起來", (mark, before, after) => {
    expect(show(wrap(...at(before), mark, "字"))).toBe(after);
  });
  it.each([
    ["bold", "我**«今天»**去", "我«今天»去"],
    ["italic", "我*«今天»*去", "我«今天»去"],
    ["strike", "我~~«今天»~~去", "我«今天»去"],
    ["code", "我`«今天»`去", "我«今天»去"],
  ] as const)("%s：再按一次拿掉", (mark, before, after) => {
    expect(show(wrap(...at(before), mark, "字"))).toBe(after);
  });
  it("選取包含符號也拿得掉", () => {
    expect(show(wrap(...at("我«**今天**»去"), "bold", "字"))).toBe("我«今天»去");
  });
  it("沒選取：插入符號和預設字，預設字選起來", () => {
    expect(show(wrap(...at("我«»去"), "bold", "粗體字"))).toBe("我**«粗體字»**去");
  });
  it("選取前後的空白留在外面（`**今天 **` 網站不會變粗）", () => {
    expect(show(wrap(...at("« 今天 »去"), "bold", "字"))).toBe(" **«今天»** 去");
  });
  it("斜體和粗體疊在一起：各自加、各自拿掉", () => {
    expect(show(wrap(...at("**«今天»**"), "italic", "字"))).toBe("***«今天»***");
    expect(show(wrap(...at("***«今天»***"), "italic", "字"))).toBe("**«今天»**");
    expect(show(wrap(...at("*«今天»*"), "bold", "字"))).toBe("***«今天»***");
    expect(show(wrap(...at("***«今天»***"), "bold", "字"))).toBe("*«今天»*");
  });
  it("粗體裡面按斜體不會被當成已經是斜體", () => {
    expect(show(wrap(...at("**«今天»**"), "italic", "字"))).not.toBe("*«今天»*");
  });
  it("多行：每一行各自包（跨段落包不起來），空行不動；再按一次全部拿掉", () => {
    const once = wrap(...at("«一\n\n二»"), "bold", "字");
    expect(show(once)).toBe("«**一**\n\n**二**»");
    expect(show(wrap(once.text, once.selection, "bold", "字"))).toBe("«一\n\n二»");
  });
  it("多行有的包了有的沒包：全部包起來，不會拿掉", () => {
    expect(show(wrap(...at("«**一**\n二»"), "bold", "字"))).toBe("«**一**\n**二**»");
  });
});

describe("toggleLines：標題、清單、編號、引言", () => {
  it("作用在游標那一行，游標跟著移", () => {
    expect(show(toggleLines(...at("第一行\n第«»二行"), "h2"))).toBe("第一行\n## 第«»二行");
  });
  it("再按一次拿掉", () => {
    expect(show(toggleLines(...at("## 第«»二行"), "h2"))).toBe("第«»二行");
    expect(show(toggleLines(...at("> «a\n> b»"), "quote"))).toBe("«a\nb»");
  });
  it("標題互換：換掉舊的 #", () => {
    expect(show(toggleLines(...at("## 標«»題"), "h3"))).toBe("### 標«»題");
    expect(show(toggleLines(...at("### 標«»題"), "h2"))).toBe("## 標«»題");
    expect(show(toggleLines(...at("# 標«»題"), "h2"))).toBe("## 標«»題");
  });
  it("選取碰到的每一行，空行不加", () => {
    expect(show(toggleLines(...at("«a\nb»"), "ul"))).toBe("«- a\n- b»");
    expect(show(toggleLines(...at("«a\n\nb»"), "quote"))).toBe("«> a\n\n> b»");
  });
  it("選取從一行中間開始：整行都算", () => {
    expect(show(toggleLines(...at("ab«c\nd»e"), "ul"))).toBe("«- abc\n- de»");
  });
  it("選取停在下一行開頭：那一行不算", () => {
    expect(show(toggleLines(...at("«a\n»b"), "quote"))).toBe("«> a\n»b");
  });
  it("編號從 1 開始往下數；清單和編號互換", () => {
    expect(show(toggleLines(...at("«a\nb\nc»"), "ol"))).toBe("«1. a\n2. b\n3. c»");
    expect(show(toggleLines(...at("«- a\n- b»"), "ol"))).toBe("«1. a\n2. b»");
    expect(show(toggleLines(...at("«1. a\n2. b»"), "ul"))).toBe("«- a\n- b»");
    expect(show(toggleLines(...at("«1. a\n2. b»"), "ol"))).toBe("«a\nb»");
  });
  it("有的行已經有、有的沒有：補上沒有的，不重複加", () => {
    expect(show(toggleLines(...at("«- a\nb»"), "ul"))).toBe("«- a\n- b»");
  });
  it("空行上按：加上記號，游標停在後面", () => {
    expect(show(toggleLines(...at("a\n«»"), "ul"))).toBe("a\n- «»");
    expect(show(toggleLines(...at("«»"), "h2"))).toBe("## «»");
  });
  it("引言裡的清單：引言照樣加在最前面", () => {
    expect(show(toggleLines(...at("- «»a"), "quote"))).toBe("> - «»a");
  });
});

describe("insertRule：分隔線自成一段", () => {
  it("插在游標那一行後面，前後各空一行，游標到下一段", () => {
    expect(show(insertRule(...at("上面«»文字\n下面")))).toBe("上面文字\n\n---\n\n«»下面");
  });
  it("文件結尾", () => {
    expect(show(insertRule(...at("文字«»")))).toBe("文字\n\n---\n\n«»");
  });
  it("空文件", () => {
    expect(show(insertRule(...at("«»")))).toBe("---\n\n«»");
  });
  it("前後已經有空行不重複補", () => {
    expect(show(insertRule(...at("a«»\n\nb")))).toBe("a\n\n---\n\n«»b");
    expect(show(insertRule(...at("a\n\n«»\n\nb")))).toBe("a\n\n---\n\n«»b");
  });
  it("有選取：插在選取最後那一行後面，不刪選取的字", () => {
    expect(show(insertRule(...at("«a\nb»\nc")))).toBe("a\nb\n\n---\n\n«»c");
  });
});

describe("link：連結", () => {
  it("選取的字變成連結文字，游標停在連結後面", () => {
    expect(show(link(...at("看«這裡»吧"), "https://zuexx.pages.dev/", "連結文字"))).toBe("看[這裡](https://zuexx.pages.dev/)«»吧");
  });
  it("沒選取：插入預設字並選起來", () => {
    expect(show(link(...at("看«»"), "https://a.b/", "連結文字"))).toBe("看[«連結文字»](https://a.b/)");
  });
  it("網址前後的空白拿掉；有空白或括號用 <> 包起來", () => {
    expect(link(...at("«a»"), "  https://a.b/  ", "x").text).toBe("[a](https://a.b/)");
    expect(link(...at("«a»"), "https://a.b/c d", "x").text).toBe("[a](<https://a.b/c d>)");
    expect(link(...at("«a»"), "https://a.b/(c)", "x").text).toBe("[a](<https://a.b/(c)>)");
  });
});

describe("ink：四種顏色", () => {
  it("包 <span class=\"ink-…\">", () => {
    expect(show(ink(...at("我«今天»去"), "accent", "字"))).toBe(`我${span("accent", "«今天»")}去`);
  });
  it("同色再按一次拿掉", () => {
    expect(show(ink(...at(`我${span("accent", "«今天»")}去`), "accent", "字"))).toBe("我«今天»去");
    expect(show(ink(...at(`我«${span("dim", "今天")}»去`), "dim", "字"))).toBe("我«今天»去");
  });
  it("換色就換 class", () => {
    expect(show(ink(...at(`我${span("accent", "«今天»")}去`), "green", "字"))).toBe(`我${span("green", "«今天»")}去`);
    expect(show(ink(...at(`«${span("amber", "今天")}»`), "dim", "字"))).toBe(span("dim", "«今天»"));
  });
  it("沒選取：插入預設字並選起來", () => {
    expect(show(ink(...at("«»"), "amber", "上色的字"))).toBe(span("amber", "«上色的字»"));
  });
  it("多行：每一行各自包", () => {
    expect(show(ink(...at("«一\n\n二»"), "green", "字"))).toBe(`«${span("green", "一")}\n\n${span("green", "二")}»`);
  });
  it("裡面有粗體照樣包", () => {
    expect(show(ink(...at("«**今天**»"), "accent", "字"))).toBe(span("accent", "«**今天**»"));
  });
});

describe("CRLF 文章：工具列在 LF 上做，寫回時照原檔換行", () => {
  it("withBody 把工具列加的換行也轉回 CRLF", () => {
    const file = "---\r\ntitle: t\r\n---\r\n\r\n第一段\r\n第二段\r\n";
    const body = bodyOf(file).replace(/\r\n/g, "\n");
    const caret = body.indexOf("第一段") + 3;
    const ruled = insertRule(body, { start: caret, end: caret });
    const listed = toggleLines(ruled.text, { start: 0, end: 3 }, "ul");
    expect(withBody(file, listed.text)).toBe("---\r\ntitle: t\r\n---\r\n\r\n- 第一段\r\n\r\n---\r\n\r\n第二段\r\n");
  });
});

describe("linkTarget：連結網址防呆", () => {
  it.each([
    ["https://a.b/", "https://a.b/"],
    ["  http://a.b  ", "http://a.b"],
    ["zuexx.pages.dev/posts/x", "https://zuexx.pages.dev/posts/x"],
    ["www.example.com", "https://www.example.com"],
    ["mailto:a@b.c", "mailto:a@b.c"],
    ["/posts/2026-12-10", "/posts/2026-12-10"],
    ["#結尾", "#結尾"],
  ])("%j → %j", (input, out) => expect(linkTarget(input)).toBe(out));
  it.each(["", "   ", "javascript:alert(1)", "JavaScript:x", "data:text/html,x", "vbscript:x", "file:///C:/x", "看這裡"])("不接受 %j", (input) =>
    expect(linkTarget(input)).toBeNull(),
  );
});
