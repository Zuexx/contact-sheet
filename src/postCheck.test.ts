import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PostFile } from "./ipc/bindings";
import { dateFix, draftsIn, problems, warnsOnly } from "./postCheck";

const A = "3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47";
const B = "0b7c4d2a-1e3f-4a5b-9c6d-7e8f9a0b1c2d";
const GONE = "5d6e7f80-91a2-4b3c-8d4e-5f60718293a4";
const photos = new Set([A, B]);

const file = (name: string, text: string): PostFile => ({ name, text, version: "v", published: false, encoding: null });
const post = (front: string, body = "\n文字\n") => `---\n${front}---\n${body}`;
const ok = (front = "", body?: string) => post(`title: 標題\ndate: 2026-12-10T14:30+08:00\n${front}`, body);
const check = (text: string) => problems([file("a", text)], [], photos);

describe("problems：發布前檢查", () => {
  it("沒問題的文章", () => {
    expect(check(ok(`description: 摘要\ncover: ${A}\nphotos:\n  - ${B}\nfont: kai\ndraft: false\n`, `\n![](photo:${A})\n\n<span class="ink-accent">紅</span>\n`))).toEqual([]);
  });
  it("日期只有日子、YAML 時間戳也可以", () => {
    expect(check(post("title: t\ndate: 2026-12-05\n"))).toEqual([]);
    expect(check(post("title: t\ndate: 2026-12-05T14:30:00Z\n"))).toEqual([]);
    expect(check(post("title: t\ndate: \"2026-12-05T14:30:15.5-03:30\"\n"))).toEqual([]);
    expect(check(post("title: t\ndate: 2026-12-05 14:30:00 +08:00\n"))).toEqual([]);
  });
  it("空標題、只有空白、沒有 title 欄位、沒有 frontmatter", () => {
    expect(check(post("title: \"\"\ndate: 2026-12-10\n"))).toEqual([{ kind: "noTitle", post: "a" }]);
    expect(check(post("title: \"  　\"\ndate: 2026-12-10\n"))).toEqual([{ kind: "noTitle", post: "a" }]);
    expect(check(post("date: 2026-12-10\n"))).toEqual([{ kind: "noTitle", post: "a" }]);
    expect(check("只有內文\n")).toEqual([{ kind: "noTitle", post: "a" }, { kind: "badDate", post: "a", date: "" }]);
  });
  it("日期網站讀不了：月份 13（字串）、沒有日期、讀不懂的字、數字", () => {
    expect(check(post("title: t\ndate: \"2026-13-01\"\n"))).toEqual([{ kind: "badDate", post: "a", date: "2026-13-01" }]);
    expect(check(post("title: t\n"))).toEqual([{ kind: "badDate", post: "a", date: "" }]);
    expect(check(post("title: t\ndate: 下週\n"))).toEqual([{ kind: "badDate", post: "a", date: "下週" }]);
    expect(check(post("title: t\ndate: 20261210\n"))).toEqual([{ kind: "badDate", post: "a", date: "20261210" }]);
  });
  it("日期網站讀得了但不標準：只提醒，不擋", () => {
    const odd = (front: string, date: string) => {
      const found = check(post(`title: t\n${front}`));
      expect(found).toEqual([{ kind: "oddDate", post: "a", date }]);
      expect(found.every(warnsOnly)).toBe(true);
    };
    odd("date: 2026/12/10\n", "2026/12/10");
    odd("date: 2026/1/5 9:05\n", "2026/1/5 9:05");
    odd("date: 2026-13-01\n", "2026-13-01");
    odd("date: 2019-03-04 10:00:00 +0800\n", "2019-03-04 10:00:00 +0800");
    odd("date: 2019-03-04 10:00\n", "2019-03-04 10:00");
  });
  it("字串日期不靠引擎的 new Date：app（WebKit）讀得了、網站建置（Node）讀不了的也擋", () => {
    const bad = (date: string) => expect(check(post(`title: t\ndate: "${date}"\n`))).toEqual([{ kind: "badDate", post: "a", date }]);
    bad("December 10, 2026 at 2:30 PM");
    bad("2026-12-10T14:30:60");
    bad("2026-02-30T10:00+08:00");
    bad("2026/02/30");
    bad("2026/12/10 24:00");
    bad("2026-12-10 14:30:00 UTC");
  });
  it("內文、photos:、cover: 各引用一張不存在的照片", () => {
    expect(check(ok("", `\n![](photo:${GONE})\n`))).toEqual([{ kind: "missingPhoto", post: "a", id: GONE }]);
    expect(check(ok(`photos:\n  - ${A}\n  - ${GONE}\n`))).toEqual([{ kind: "missingPhoto", post: "a", id: GONE }]);
    expect(check(ok(`cover: ${GONE}\n`))).toEqual([{ kind: "missingPhoto", post: "a", id: GONE }]);
  });
  it("網站會當成圖片的其他寫法也算", () => {
    expect(check(ok("", `\n![](<photo:${GONE}>)\n`))).toEqual([{ kind: "missingPhoto", post: "a", id: GONE }]);
    expect(check(ok("", `\n![說明](photo:${GONE} "標題")\n`))).toEqual([{ kind: "missingPhoto", post: "a", id: GONE }]);
    expect(check(ok("", `\n![x][r]\n\n[r]: photo:${GONE}\n`))).toEqual([{ kind: "missingPhoto", post: "a", id: GONE }]);
    expect(check(ok("", `\n<img src="photo:${GONE}">\n`))).toEqual([{ kind: "missingPhoto", post: "a", id: GONE }]);
  });
  it("參考式圖片照 Markdown 解析：實體字元、跳脫、定義在引言或清單裡", () => {
    const gone = [{ kind: "missingPhoto", post: "a", id: GONE }];
    expect(check(ok("", `\n![x][r]\n\n[r]: photo&#58;${GONE}\n`))).toEqual(gone);
    expect(check(ok("", `\n![x][r]\n\n[r]: photo\\:${GONE}\n`))).toEqual(gone);
    expect(check(ok("", `\n![x][r]\n\n> [r]: photo:${GONE}\n`))).toEqual(gone);
    expect(check(ok("", `\n![x][r]\n\n- [r]: photo:${GONE}\n`))).toEqual(gone);
  });
  it("參考式的本機圖片", () => {
    expect(check(ok("", "\n![x][r]\n\n[r]: ./a.jpg\n"))).toEqual([{ kind: "localImage", post: "a", src: "./a.jpg" }]);
    expect(check(ok("", "\n![r][]\n\n[R]: <b c.jpg>\n"))).toEqual([{ kind: "localImage", post: "a", src: "b c.jpg" }]);
    expect(check(ok("", "\n[x][r] 是連結不是圖片\n\n[r]: ./a.pdf\n"))).toEqual([]);
  });
  it("同一張不存在的照片只列一次", () => {
    expect(check(ok(`cover: ${GONE}\n`, `\n![](photo:${GONE})\n\n![](photo:${GONE})\n`))).toEqual([{ kind: "missingPhoto", post: "a", id: GONE }]);
  });
  it("文字裡寫 photo: 當例子不算", () => {
    expect(check(ok("", `\n寫 photo:${GONE} 就好\n`))).toEqual([]);
  });
  it("照片以外的本機圖片網站建置會失敗", () => {
    expect(check(ok("", "\n![](./a.jpg)\n"))).toEqual([{ kind: "localImage", post: "a", src: "./a.jpg" }]);
    expect(check(ok("", "\n![](https://example.com/a.jpg)\n\n![](/favicon.svg)\n"))).toEqual([]);
  });
  it("草稿也擋", () => {
    expect(check(ok(`draft: true\ncover: ${GONE}\n`))).toEqual([{ kind: "missingPhoto", post: "a", id: GONE }]);
  });
  it("frontmatter 解析不了", () => {
    expect(check("---\ntitle: [\n---\n")).toEqual([{ kind: "unreadable", post: "a", error: expect.objectContaining({ kind: "yaml" }) }]);
    expect(check("---\ntitle: a\ntitle: b\n---\n")).toEqual([{ kind: "unreadable", post: "a", error: expect.objectContaining({ kind: "yaml" }) }]);
    expect(check("+++\ntitle = \"a\"\n+++\n")).toEqual([{ kind: "unreadable", post: "a", error: { kind: "toml" } }]);
  });
  it("欄位型別不對（網站 schema 讀不了）", () => {
    expect(check(ok("draft: \"yes\"\n"))).toEqual([{ kind: "badField", post: "a", field: "draft" }]);
    expect(check(ok("description:\n"))).toEqual([{ kind: "badField", post: "a", field: "description" }]);
    expect(check(ok(`photos: ${A}\n`))).toEqual([{ kind: "badField", post: "a", field: "photos" }]);
    expect(check(post("title: 123\ndate: 2026-12-10\n"))).toEqual([{ kind: "badField", post: "a", field: "title" }]);
  });
  it("merge key 帶進來的欄位照網站的方式算", () => {
    expect(check(ok("<<: { draft: \"yes\" }\n"))).toEqual([{ kind: "badField", post: "a", field: "draft" }]);
  });
  it("不認得的字型", () => {
    expect(check(ok("font: comic\n"))).toEqual([{ kind: "badFont", post: "a", font: "comic" }]);
    expect(check(ok("font: \"\"\n"))).toEqual([{ kind: "badFont", post: "a", font: "" }]);
  });
  it("不認得的 ink- 顏色：只提醒（網站建得起來，只是不變色）", () => {
    const found = check(ok("", "\n<span class=\"ink-pink\">粉</span> <span class='big ink-dim'>灰</span>\n"));
    expect(found).toEqual([{ kind: "badInk", post: "a", ink: "ink-pink" }]);
    expect(found.every(warnsOnly)).toBe(true);
  });
  it("網站建置不了的檔名和 slug:", () => {
    expect(problems([file("!!!", ok())], [], photos)).toEqual([{ kind: "badName", post: "!!!" }]);
    expect(problems([file("🎉", ok())], [], photos)).toEqual([{ kind: "badName", post: "🎉" }]);
    expect(problems([file("🎉 旅行", ok()), file("日記", ok()), file("_", ok())], [], photos)).toEqual([]);
    expect(check(ok("slug: ../x\n"))).toEqual([{ kind: "badSlug", post: "a", slug: "../x" }]);
    expect(check(ok("slug: 2019/./trip\n"))).toEqual([{ kind: "badSlug", post: "a", slug: "2019/./trip" }]);
    expect(check(ok("slug: 2019/trip\n"))).toEqual([]);
  });
  it("app 讀不了的檔案也列出來", () => {
    expect(problems([], ["b.md"], photos)).toEqual([{ kind: "cannotRead", post: "b.md" }]);
  });
  it("好幾篇照檔名排", () => {
    const list = problems([file("z", post("date: 2026-12-10\n")), file("b", post("date: 2026-12-10\n"))], [], photos);
    expect(list.map((p) => p.post)).toEqual(["b", "z"]);
  });
});

describe("draftsIn：待發布裡的草稿", () => {
  const changes = (paths: string[]) => paths.map((path) => ({ path, kind: "Modified" as const }));
  it("只列這次要提交的草稿", () => {
    const posts = [file("a", ok("draft: true\n")), file("b", ok("draft: true\n")), file("c", ok())];
    expect(draftsIn(posts, changes(["site/src/content/posts/a.md", "site/src/content/posts/c.md"])).map((p) => p.name)).toEqual(["a"]);
  });
  it("刪掉的草稿不算", () => {
    const posts = [file("a", ok("draft: true\n"))];
    expect(draftsIn(posts, [{ path: "site/src/content/posts/a.md", kind: "Deleted" }])).toEqual([]);
  });
});

describe("dateFix：日期改成標準格式", () => {
  const originalTz = process.env.TZ;
  beforeAll(() => { process.env.TZ = "Asia/Taipei"; });
  afterAll(() => { process.env.TZ = originalTz; });
  const fix = (date: string) => dateFix(file("a", post(`title: t\ndate: ${date}\nfont: kai\n`, "\n內文\n")));

  it("只提醒的形狀照字面轉，有時區就用那個時區、沒有就用電腦的時區", () => {
    expect(fix("2026/12/10")?.date).toBe("2026-12-10T00:00+08:00");
    expect(fix("2026/1/5 9:05")?.date).toBe("2026-01-05T09:05+08:00");
    expect(fix("2019-03-04 10:00:00 -0500")?.date).toBe("2019-03-04T10:00-05:00");
    expect(fix("\"2019-03-04 10:00:30\"")?.date).toBe("2019-03-04T10:00:30+08:00");
  });
  it("YAML 時間戳進位過的照網站算出來的那一刻", () => {
    expect(fix("2026-13-01")?.date).toBe("2027-01-01T08:00+08:00");
  });
  it("app 讀得懂的其他寫法用 app 讀到的時間", () => {
    expect(fix("\"December 10, 2026 14:30\"")?.date).toBe("2026-12-10T14:30+08:00");
  });
  it("讀不懂、沒有日期、已經是標準格式的不給", () => {
    expect(fix("\"2026-02-30T10:00+08:00\"")).toBeNull();
    expect(fix("下週")).toBeNull();
    expect(fix("2026-12-10T14:30+08:00")).toBeNull();
    expect(dateFix(file("a", post("title: t\n")))).toBeNull();
  });
  it("只換日期，其他欄位和內文照舊；改完檢查不再有日期問題", () => {
    const fixed = fix("2026/12/10");
    expect(fixed?.text).toBe(post("title: t\ndate: 2026-12-10T00:00+08:00\nfont: kai\ndraft: false\n", "\n內文\n"));
    expect(problems([file("a", fixed?.text ?? "")], [], photos)).toEqual([]);
  });
});
