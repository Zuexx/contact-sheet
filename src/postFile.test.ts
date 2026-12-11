import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseDocument, type DocumentOptions, type ParseOptions, type SchemaOptions } from "yaml";
import { POST_FONTS, newPost, parsePost, writePost, writeRaw, type Fields, type Parsed, type PostFont } from "./postFile";

const FONTS: PostFont[] = ["", ...POST_FONTS];

const ASTRO: DocumentOptions & SchemaOptions & ParseOptions = { customTags: ["timestamp"], merge: true, schema: "core" };
const FRONT = /(?:^﻿?|^\s*\n)(?:---|\+\+\+)([\s\S]*?\n)(?:---|\+\+\+)/;

function astro(text: string): { data: Record<string, unknown>; body: string } {
  const m = FRONT.exec(text);
  if (!m) throw new Error("no frontmatter");
  const doc = parseDocument(m[1], ASTRO);
  if (doc.errors.length) throw doc.errors[0];
  return { data: doc.toJS() as Record<string, unknown>, body: text.slice(m.index + m[0].length) };
}

function parsed(text: string): Parsed {
  const r = parsePost(text);
  if (!r.ok) throw new Error(`unreadable: ${JSON.stringify(r.error)}`);
  return r.post;
}

const fields = (over: Partial<Fields> = {}): Fields => ({
  title: "第一捲",
  date: "2026-12-10T14:30+08:00",
  description: "",
  cover: "",
  photos: [],
  font: "",
  draft: false,
  ...over,
});

describe("parsePost：讀 frontmatter", () => {
  it("認得的欄位進表單", () => {
    const p = parsed("---\ntitle: 第一捲\ndate: 2026-12-10T14:30+08:00\ndescription: 摘要\ncover: abc\nphotos:\n  - a\n  - b\ndraft: true\n---\n\n內文\n");
    expect(p.fields).toEqual({ title: "第一捲", date: "2026-12-10T14:30+08:00", description: "摘要", cover: "abc", photos: ["a", "b"], font: "", draft: true });
    expect(p.body).toBe("\n\n內文\n");
    expect(p.extra).toHaveLength(0);
  });
  it("YAML 當成日期的值照原本的字", () => {
    expect(parsed("---\ntitle: t\ndate: 2026-12-05\n---\n").fields.date).toBe("2026-12-05");
    expect(parsed("---\ntitle: t\ndate: 2026-12-10T14:30:00+08:00\n---\n").fields.date).toBe("2026-12-10T14:30:00+08:00");
  });
  it("沒寫的欄位是預設值", () => {
    expect(parsed("---\ntitle: t\n---\n").fields).toEqual({ title: "t", date: "", description: "", cover: "", photos: [], font: "", draft: false });
    expect(parsed("---\n---\nbody").fields.title).toBe("");
  });
  it("沒有 frontmatter 的檔案：整份是內文", () => {
    const p = parsed("只有字\n");
    expect(p.rawFront).toBeNull();
    expect(p.body).toBe("只有字\n");
  });
  it("YAML 壞掉回 ok: false、不丟例外，內文照樣拿得到", () => {
    const r = parsePost("---\ntitle: [unclosed\n---\n\n內文");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error.kind).toBe("yaml");
    expect(r.raw.body).toBe("\n\n內文");
    expect(writeRaw(r.raw)).toBe("---\ntitle: [unclosed\n---\n\n內文");
  });
  it.each([
    ["title: 123", "title"],
    ["title: [a]", "title"],
    ["title: t\ndate: [1]", "date"],
    ["title: t\ndescription: 1", "description"],
    ["title: t\ncover:", "cover"],
    ["title: t\nphotos: a", "photos"],
    ["title: t\nphotos: [1]", "photos"],
    ["title: t\ndraft: yes", "draft"],
    ["title: t\nfont: comic", "font"],
    ["title: t\nfont: 1", "font"],
    ["title: t\nfont: Serif", "font"],
  ])("網站不收的型別回 field 錯誤：%j", (front, field) => {
    const r = parsePost(`---\n${front}\n---\n`);
    expect(r).toMatchObject({ ok: false, error: { kind: "field", field } });
  });
  it("重複的 key、不是對照表、TOML 都讀不了", () => {
    expect(parsePost("---\ntitle: a\ntitle: b\n---\n")).toMatchObject({ ok: false, error: { kind: "yaml" } });
    expect(parsePost("---\n- a\n---\n")).toMatchObject({ ok: false, error: { kind: "notMap" } });
    expect(parsePost('+++\ntitle = "a"\n+++\n')).toMatchObject({ ok: false, error: { kind: "toml" } });
  });
});

describe("writeRaw：只改內文時 frontmatter 原樣寫回", () => {
  it.each([
    "---\ntitle: t # 註解\nzeta: 1\ndate: 2026-12-05\n---\n\n內文\n",
    "﻿---\r\ntitle: t\r\n---\r\n\r\n內文\r\n",
    "\n\n---\ntitle: t\n---\nbody",
    "沒有 frontmatter",
    "",
  ])("整份和輸入一樣 %j", (text) => {
    const r = parsePost(text);
    expect(writeRaw(r.ok ? r.post : r.raw)).toBe(text);
  });
});

describe("writePost：表單改了，frontmatter 重寫", () => {
  it("固定順序、空的選填不寫、草稿一定寫", () => {
    const p = parsed("---\ndraft: true\nphotos: [b]\ntitle: old\n---\n\n內文\n");
    expect(writePost(p, fields({ photos: ["a", "b"] }))).toBe(
      "---\ntitle: 第一捲\ndate: 2026-12-10T14:30+08:00\nphotos:\n  - a\n  - b\ndraft: false\n---\n\n內文\n",
    );
  });
  it("全部欄位", () => {
    const out = writePost(parsed("---\ntitle: x\n---\n"), fields({ description: "d", cover: "c", draft: true }));
    expect(out).toBe("---\ntitle: 第一捲\ndate: 2026-12-10T14:30+08:00\ndescription: d\ncover: c\ndraft: true\n---\n");
  });
  it("不認得的欄位（字串、清單、巢狀）原樣放在後面，註解拿掉", () => {
    const p = parsed("---\n# 開頭\nlayout: wide # 版型\ntitle: t\ntags: [a, b]\nmeta:\n  # 裡面\n  author: z\n  n: 1\n---\nbody");
    expect(writePost(p, fields())).toBe(
      "---\ntitle: 第一捲\ndate: 2026-12-10T14:30+08:00\ndraft: false\nlayout: wide\ntags: [ a, b ]\nmeta:\n  author: z\n  n: 1\n---\nbody",
    );
  });
  it("日期沒改時照原本的寫法（不加引號）", () => {
    const p = parsed("---\ntitle: t\ndate: 2026-12-05\n---\n");
    expect(writePost(p, { ...p.fields, title: "u" })).toBe("---\ntitle: u\ndate: 2026-12-05\ndraft: false\n---\n");
  });
  it.each(["123", "yes", "true", "null", "a: b", "say \"hi\" 'x'", "# 不是註解", "- 不是清單", "  前後空白  ", "兩行\n文字", "---", "x".repeat(200), "[a]", "@at", "%p", "&a", "*a", "!t", "2026-12-05"])(
    "標題 %j 寫回後網站讀到一樣的字",
    (title) => {
      const out = writePost(parsed("---\ntitle: t\n---\n內文"), fields({ title, description: title }));
      const { data, body } = astro(out);
      expect(data.title).toBe(title);
      expect(data.description).toBe(title);
      expect(body).toBe("\n內文");
      expect(parsed(out).fields.title).toBe(title);
    },
  );
  it("CRLF 檔案的 frontmatter 用 CRLF，內文一個位元組都不變", () => {
    const text = "﻿---\r\ntitle: t\r\n---\r\n\r\n內文\r\n---\r\n還有\r\n";
    const out = writePost(parsed(text), fields());
    expect(out).toBe("﻿---\r\ntitle: 第一捲\r\ndate: 2026-12-10T14:30+08:00\r\ndraft: false\r\n---\r\n\r\n內文\r\n---\r\n還有\r\n");
  });
  it("內文結尾沒換行、內文裡有 ---、frontmatter 前有空行", () => {
    const text = "\n\n---\ntitle: t\n---\n上\n---\n下";
    const out = writePost(parsed(text), fields());
    expect(out).toBe("\n\n---\ntitle: 第一捲\ndate: 2026-12-10T14:30+08:00\ndraft: false\n---\n上\n---\n下");
    expect(parsed(out).body).toBe("\n上\n---\n下");
  });
  it("沒有 frontmatter 的檔案：加在最前面，原本的字接在後面", () => {
    expect(writePost(parsed("只有字\n"), fields())).toBe("---\ntitle: 第一捲\ndate: 2026-12-10T14:30+08:00\ndraft: false\n---\n只有字\n");
  });
});

describe("newPost", () => {
  it("草稿、日期是現在、沒有內文", () => {
    const p = newPost(new Date(2026, 11, 10, 14, 30));
    expect(p.fields.draft).toBe(true);
    expect(p.fields.title).toBe("");
    expect(new Date(p.fields.date).getTime()).toBe(new Date(2026, 11, 10, 14, 30).getTime());
    const out = writePost(p, p.fields);
    const { data } = astro(out);
    expect(data.draft).toBe(true);
    expect(parsed(out).body).toBe(p.body);
  });
});

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const PIECES = ["a", "字", " ", "\n", "\r\n", "---", "+++", "#", ":", "'", '"', "-", "\t", "![](photo:x)", "﻿", "é", "\\", "{", "[", "|", ">", "123", "yes", "%", "&", "*", "!", "@", "`"];
function text(next: () => number, max: number) {
  let out = "";
  const n = Math.floor(next() * max);
  for (let i = 0; i < n; i++) out += PIECES[Math.floor(next() * PIECES.length)];
  return out;
}
const oneLine = (s: string) => s.replace(/[\r\n﻿\t]/g, " ");

describe("property：改表單永遠不動內文", () => {
  it("隨機內文＋隨機欄位 1,000 次", () => {
    const next = rng(20261210);
    for (let i = 0; i < 1000; i++) {
      const body = text(next, 40);
      const extraKey = `k${i}`;
      const start = next() < 0.5 ? `---\ntitle: t\n${extraKey}: v\n---` : "---\n---";
      const original = parsed(start + body);
      expect(original.body).toBe(body);
      const f = fields({
        title: text(next, 8),
        description: oneLine(text(next, 6)),
        cover: oneLine(text(next, 3)),
        photos: Array.from({ length: Math.floor(next() * 3) }, () => oneLine(text(next, 3))),
        font: FONTS[Math.floor(next() * FONTS.length)],
        draft: next() < 0.5,
      });
      const out = writePost(original, f);
      const again = parsePost(out);
      if (!again.ok) throw new Error(`unreadable after write: ${JSON.stringify(out)}`);
      expect(again.post.body).toBe(body);
      expect(again.post.fields).toEqual(f);
      expect(astro(out).body).toBe(body);
    }
  });
});

describe("font：每篇一種字型", () => {
  it.each(["serif", "kai", "iansui"] as const)("讀得到 %s", (font) => {
    expect(parsed(`---\ntitle: t\nfont: ${font}\n---\n`).fields.font).toBe(font);
  });
  it("沒寫是預設（空字串）", () => {
    expect(parsed("---\ntitle: t\n---\n").fields.font).toBe("");
  });
  it("寫在 draft 前面；預設不寫", () => {
    expect(writePost(parsed("---\ntitle: x\n---\n"), fields({ font: "kai", photos: ["a"] }))).toBe(
      "---\ntitle: 第一捲\ndate: 2026-12-10T14:30+08:00\nphotos:\n  - a\nfont: kai\ndraft: false\n---\n",
    );
    expect(writePost(parsed("---\ntitle: x\nfont: kai\n---\n"), fields())).toBe("---\ntitle: 第一捲\ndate: 2026-12-10T14:30+08:00\ndraft: false\n---\n");
  });
  it("和網站的 enum 一樣", () => {
    const config = readFileSync(new URL("../site/src/content.config.ts", import.meta.url), "utf8");
    const m = /font: z\.enum\(\[([^\]]*)\]\)/.exec(config);
    expect(m?.[1].split(",").map((s) => s.trim().replace(/^'|'$/g, ""))).toEqual([...POST_FONTS]);
  });
});
