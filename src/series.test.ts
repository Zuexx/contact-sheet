import { describe, expect, it } from "vitest";
import type { Candidate, PhotoRecord_Serialize as PhotoRecord, Series_Serialize as Series } from "./ipc/bindings";
import { tidySlugInput } from "./postSlug";
import { UNKNOWN, batchHasRenders, isCover, moveSeries, seriesMenu, seriesSlugProblem } from "./series";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const photo = (n: number, extra: Partial<PhotoRecord> = {}): PhotoRecord => ({
  id: uid(n), file: `${n}.png`, taken: "2026-12-19T10:00:00", width: 1024, height: 1024, sizes: [640], placeholder: "", color: "#333333",
  make: "ComfyUI", model: "", lens: null, focal: null, focal35: null, aperture: null, shutter: null, iso: null, ev: null,
  title: "", caption: "", render: { tool: "ComfyUI", prompt: "p" }, ...extra,
});

const camera = (n: number): PhotoRecord => {
  const p = photo(n, { make: "RICOH", model: "GR III" });
  delete p.render;
  return p;
};

const series: Series[] = [
  { slug: "taiwan", name: "台灣各縣市" },
  { slug: "posters", name: "Posters", cover: uid(2) },
  { slug: "empty", name: "Archive" },
];

describe("主題代號", () => {
  it("輸入時大寫轉小寫、空白轉 -", () => {
    expect(tidySlugInput("Taiwan Cities")).toBe("taiwan-cities");
  });
  it("格式不對", () => {
    expect(seriesSlugProblem("Taiwan", [], [])).toBe("invalid");
    expect(seriesSlugProblem("", [], [])).toBe("invalid");
    expect(seriesSlugProblem("a--b", [], [])).toBe("invalid");
  });
  it("unknown 保留", () => {
    expect(seriesSlugProblem(UNKNOWN, [], [])).toBe("reserved");
  });
  it("別的主題用了", () => {
    expect(seriesSlugProblem("taiwan", ["taiwan", "posters"], [])).toBe("taken");
  });
  it("可以用", () => {
    expect(seriesSlugProblem("cities", ["taiwan"], ["taiwan"])).toBeNull();
  });
  it("改名時：和自己現在的代號一樣不算重複", () => {
    expect(seriesSlugProblem("taiwan", ["taiwan"], ["taiwan"], "taiwan")).toBeNull();
  });
  it("改名時：已發布的主題不能改代號", () => {
    expect(seriesSlugProblem("cities", ["taiwan"], ["taiwan"], "taiwan")).toBe("locked");
  });
  it("改名時：還沒發布的主題可以改代號", () => {
    expect(seriesSlugProblem("cities", ["taiwan"], [], "taiwan")).toBeNull();
    expect(seriesSlugProblem("posters", ["taiwan", "posters"], [], "taiwan")).toBe("taken");
  });
});

describe("seriesMenu", () => {
  const photos = [
    photo(1, { series: "taiwan" }),
    photo(2, { series: "posters" }),
    photo(3, { series: "posters" }),
    photo(4),
    camera(5),
  ];
  it("有照片的主題照名稱排，括號是張數，Unknown 最後", () => {
    expect(seriesMenu(series, photos, "taiwan")).toEqual([
      { slug: "posters", label: "Posters", count: 2 },
      { slug: "taiwan", label: "台灣各縣市", count: 1 },
      { slug: null, label: "Unknown", count: 1 },
    ]);
  });
  it("空主題不列，除非是這張現在的主題", () => {
    expect(seriesMenu(series, photos, null).map((m) => m.slug)).toEqual(["posters", "taiwan", null]);
    expect(seriesMenu(series, [photo(9, { series: "empty" })], "empty").map((m) => m.slug)).toEqual(["empty", null]);
  });
  it("相機照片不算進 Unknown", () => {
    expect(seriesMenu(series, [camera(5)], null)).toEqual([{ slug: null, label: "Unknown", count: 0 }]);
  });
});

describe("seriesMenu 主題表裡沒有的代號", () => {
  it("目前這張的代號不在主題表時用代號當名稱，不顯示成 Unknown", () => {
    const menu = seriesMenu([], [photo(1, { series: "taiwan" }), photo(2, { series: "taiwan" })], "taiwan");
    expect(menu.map((m) => [m.slug, m.label, m.count])).toEqual([["taiwan", "taiwan", 2], [null, "Unknown", 0]]);
  });
});

describe("isCover", () => {
  it("手動設的封面才算", () => {
    expect(isCover(series, photo(2, { series: "posters" }))).toBe(true);
    expect(isCover(series, photo(3, { series: "posters" }))).toBe(false);
    expect(isCover(series, photo(1, { series: "taiwan" }))).toBe(false);
    expect(isCover(series, photo(2))).toBe(false);
  });
});

describe("batchHasRenders", () => {
  const candidates: Candidate[] = [
    { kind: "New", source: "/a.png", render: true },
    { kind: "New", source: "/b.jpg", render: false },
    { kind: "Duplicate", source: "/c.png", id: uid(3), imported: "2026-12-19", render: true },
    { kind: "Unsupported", source: "/d.mov", reason: "x" },
  ];
  it("要匯入的生成圖才算", () => {
    expect(batchHasRenders(candidates, { "/a.png": "import", "/b.jpg": "import", "/c.png": "skip" })).toBe(true);
    expect(batchHasRenders(candidates, { "/a.png": "skip", "/b.jpg": "import", "/c.png": "skip" })).toBe(false);
    expect(batchHasRenders(candidates, { "/a.png": "skip", "/b.jpg": "import", "/c.png": "replace" })).toBe(true);
  });
});

describe("moveSeries", () => {
  it("改代號後照片跟著改，回傳改到的 id", () => {
    const photos = [photo(1, { series: "old" }), photo(2, { series: "taiwan" }), photo(3)];
    const moved = moveSeries(photos, "old", "new");
    expect(moved.photos.map((p) => p.series)).toEqual(["new", "taiwan", undefined]);
    expect(moved.ids).toEqual([photos[0].id]);
    expect(moved.photos[1]).toBe(photos[1]);
  });

  it("代號沒變時原樣回傳", () => {
    const photos = [photo(1, { series: "old" })];
    expect(moveSeries(photos, "old", "old")).toEqual({ photos, ids: [] });
  });
});
