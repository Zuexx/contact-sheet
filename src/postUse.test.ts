import { describe, expect, it } from "vitest";
import { inlinePhotos, photosOf } from "./postUse";

const post = (front: string, body: string) => `---\n${front}---\n${body}`;

describe("photosOf：這篇用到的照片", () => {
  it("內文、photos:、cover: 都算，照出現順序、不重複", () => {
    const text = post("title: t\ncover: c\nphotos:\n  - p\n  - a\n", "\n![](photo:a)\n\n文字 ![說明](photo:b)\n\n![](photo:a)\n");
    expect(photosOf(text)).toEqual(["c", "a", "b", "p"]);
  });
  it("沒有照片", () => {
    expect(photosOf(post("title: t\n", "\n只有字\n"))).toEqual([]);
  });
  it("不是 photo: 的圖片、文字裡寫 photo: 不算", () => {
    expect(photosOf(post("title: t\n", "\n![](a.jpg)\n\n寫 photo:x 當例子\n"))).toEqual([]);
  });
  it("圖片有標題也算", () => {
    expect(photosOf(post("title: t\n", '\n![](photo:a "標題")\n'))).toEqual(["a"]);
  });
  it("frontmatter 壞了還是看內文", () => {
    expect(photosOf("---\ntitle: [\n---\n\n![](photo:a)\n")).toEqual(["a"]);
  });
  it("沒有 frontmatter", () => {
    expect(photosOf("![](photo:a)\n")).toEqual(["a"]);
  });
});

describe("inlinePhotos：只看內文", () => {
  it("內文開頭是分隔線也不當成 frontmatter", () => {
    expect(inlinePhotos("---\n\n![](photo:a)\n\n---\n![](photo:b)\n")).toEqual(["a", "b"]);
  });
});
