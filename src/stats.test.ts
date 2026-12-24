import { describe, expect, it } from "vitest";
import type { Counts, PhotoRecord_Serialize as PhotoRecord, Stats, StatsError } from "./ipc/bindings";
import { MIN_VIEWS, sortPhotos, statsError, statsLine } from "./stats";
import { setLocale } from "./i18n";

const photo = (id: string, taken: string): PhotoRecord => ({
  id, file: `${id}.jpg`, taken, width: 3000, height: 2000, sizes: [640], placeholder: "", color: "#333333",
  make: "RICOH", model: "GR III", lens: null, focal: null, focal35: null, aperture: null, shutter: null, iso: null, ev: null,
  title: "", caption: "",
});

const stats = (...rows: [string, number, number][]): Stats => ({ photos: rows.map(([id, views, circles]): Counts => ({ id, views, circles })) });
const ids = (list: PhotoRecord[]) => list.map((p) => p.id);

const old = photo("a", "2026-01-01T00:00:00");
const mid = photo("b", "2026-06-01T00:00:00");
const late = photo("c", "2026-12-01T00:00:00");
const none = photo("d", "2026-12-20T00:00:00");

describe("sortPhotos", () => {
  it("拍攝時間：新到舊", () => {
    expect(ids(sortPhotos([old, late, mid], "taken", stats(["a", 9, 9])))).toEqual(["c", "b", "a"]);
  });

  it("沒有次數時每種排序都照拍攝時間", () => {
    for (const sort of ["taken", "circles", "underseen"] as const) expect(ids(sortPhotos([old, late, mid], sort, null))).toEqual(["c", "b", "a"]);
  });

  it("最多圈：被圈多的在前，同次數照時間，沒有資料的最後", () => {
    const s = stats(["a", 5, 3], ["b", 50, 1], ["c", 1, 3]);
    expect(ids(sortPhotos([old, mid, late, none], "circles", s))).toEqual(["c", "a", "b", "d"]);
  });

  it("看過多、圈得少：看過 20 次以上才照比例排，19 次的接在後面照時間", () => {
    const s = stats(["a", MIN_VIEWS, 10], ["b", MIN_VIEWS - 1, 0], ["c", 40, 2]);
    expect(ids(sortPhotos([old, mid, late, none], "underseen", s))).toEqual(["c", "a", "d", "b"]);
  });

  it("比例相同時看過多的在前", () => {
    const s = stats(["a", 20, 1], ["b", 40, 2]);
    expect(ids(sortPhotos([old, mid], "underseen", s))).toEqual(["b", "a"]);
  });

  it("不改到原本的陣列", () => {
    const list = [old, late];
    sortPhotos(list, "circles", stats(["a", 1, 9]));
    expect(ids(list)).toEqual(["a", "c"]);
  });
});

describe("statsLine", () => {
  it("看過 N · 被圈 M，沒有資料是 0", () => {
    setLocale("zh");
    expect(statsLine({ id: "a", views: 12, circles: 3 })).toBe("看過 12 · 被圈 3");
    expect(statsLine(undefined)).toBe("看過 0 · 被圈 0");
    setLocale("en");
    expect(statsLine({ id: "a", views: 12, circles: 3 })).toBe("Viewed 12 · circled 3");
    setLocale("zh");
  });
});

describe("statsError", () => {
  const all: StatsError[] = [
    { kind: "NoKey" }, { kind: "NoSite" }, { kind: "Offline", detail: "curl: (7)" }, { kind: "WrongKey" },
    { kind: "NotConfigured" }, { kind: "NoDatabase" }, { kind: "Server", status: 500 }, { kind: "BadReply" },
  ];

  it("每一種都有不一樣的人話，中英都有", () => {
    for (const lang of ["zh", "en"] as const) {
      setLocale(lang);
      const texts = all.map(statsError);
      expect(new Set(texts).size).toBe(all.length);
      for (const t of texts) expect(t).not.toBe("");
    }
    setLocale("zh");
    expect(statsError({ kind: "Server", status: 500 })).toContain("500");
  });

  it("看不懂的錯誤也有一句話", () => {
    expect(statsError("boom")).not.toBe("");
    expect(statsError(null)).not.toBe("");
  });
});
