import { describe, expect, it } from "vitest";
import type { PhotoRecord_Serialize as PhotoRecord } from "./ipc/bindings";
import {
  WARN_AT,
  backToGrid,
  columnsFor,
  enterSingle,
  exposure,
  formatBytes,
  layoutFlat,
  layoutRows,
  nearLimit,
  neighbor,
  newestFirst,
  photoSyntax,
  rowOf,
  select,
  singleSize,
  takenLabel,
  visibleRange,
  visibleRows,
  type Row,
  type View,
} from "./library";

const photo = (id: string, taken: string, extra: Partial<PhotoRecord> = {}): PhotoRecord => ({
  id, file: `${id}.jpg`, taken, width: 3000, height: 2000, sizes: [640, 960, 1280, 2048], placeholder: "", color: "#333333",
  make: "RICOH", model: "GR III", lens: null, focal: null, focal35: null, aperture: null, shutter: null, iso: null, ev: null,
  title: "", caption: "", ...extra,
});

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const a = photo(uid(10), "2026-11-30T16:42:10");
const b = photo(uid(30), "2026-11-30T17:19:44");
const c = photo(uid(40), "2026-11-28T09:30:12");
const d = photo(uid(50), "2026-12-01T00:00:05");

describe("newestFirst", () => {
  it("新的在前，同一秒用 id 排", () => {
    const twin = photo(uid(20), "2026-11-30T17:19:44");
    expect(newestFirst([c, a, twin, b]).map((p) => p.id)).toEqual([b.id, twin.id, a.id, c.id]);
  });
});

describe("layoutRows", () => {
  it("依拍攝日分組、新的日子在前，每列最多 columns 張", () => {
    const rows = layoutRows([a, c, b, d], 2);
    expect(rows).toEqual<Row[]>([
      { kind: "day", date: "2026-12-01" },
      { kind: "cells", ids: [d.id] },
      { kind: "day", date: "2026-11-30" },
      { kind: "cells", ids: [b.id, a.id] },
      { kind: "day", date: "2026-11-28" },
      { kind: "cells", ids: [c.id] },
    ]);
  });

  it("一天的照片超過一列就換列，不跨到別天", () => {
    const day = [1, 2, 3, 4, 5].map((n) => photo(uid(100 + n), `2026-11-30T10:00:0${n}`));
    const rows = layoutRows([...day, c], 2);
    expect(rows.map((r) => (r.kind === "day" ? r.date : r.ids.length))).toEqual(["2026-11-30", 2, 2, 1, "2026-11-28", 1]);
  });

  it("跨午夜的兩張分在不同天", () => {
    const late = photo(uid(60), "2026-11-30T23:59:59");
    const early = photo(uid(70), "2026-12-01T00:00:00");
    expect(layoutRows([late, early], 4).filter((r) => r.kind === "day")).toHaveLength(2);
  });

  it("沒有照片就沒有列；columns 小於 1 當成 1", () => {
    expect(layoutRows([], 3)).toEqual([]);
    expect(layoutRows([a, b], 0).filter((r) => r.kind === "cells")).toHaveLength(2);
  });
});

describe("layoutFlat", () => {
  it("照給的順序一列滿了就換列，沒有日期列", () => {
    const rows = layoutFlat([c, a, d, b], 3);
    expect(rows).toEqual([{ kind: "cells", ids: [c.id, a.id, d.id] }, { kind: "cells", ids: [b.id] }]);
    expect(rowOf(rows, b.id)).toBe(1);
  });

  it("沒有照片就沒有列，欄數至少 1", () => {
    expect(layoutFlat([], 3)).toEqual([]);
    expect(layoutFlat([a, b], 0)).toHaveLength(2);
  });
});

describe("rowOf", () => {
  it("找到照片所在的列", () => {
    const rows = layoutRows([a, b, c], 1);
    expect(rowOf(rows, a.id)).toBe(2);
    expect(rowOf(rows, c.id)).toBe(4);
    expect(rowOf(rows, "nope")).toBe(-1);
  });
});

describe("View：格狀和單張共用目前這張", () => {
  const grid: View = { mode: "grid", current: null, post: null };

  it("選一張只換 current，不換模式", () => {
    expect(select(grid, a.id)).toEqual({ mode: "grid", current: a.id, post: null });
  });

  it("A → C → A，目前這張不變", () => {
    const picked = select(grid, b.id);
    const single = enterSingle(picked);
    expect(single).toEqual({ mode: "single", current: b.id, post: null });
    expect(backToGrid(single)).toEqual({ mode: "grid", current: b.id, post: null });
  });

  it("沒有目前這張時進不了單張", () => {
    expect(enterSingle(grid)).toBe(grid);
  });

  it("在單張換張後回格狀，停在換到的那張", () => {
    const single = select(enterSingle(select(grid, a.id)), c.id);
    expect(backToGrid(single).current).toBe(c.id);
  });
});

describe("neighbor：← → 換張", () => {
  const order = [d.id, b.id, a.id, c.id];
  it("往前往後一張", () => {
    expect(neighbor(order, b.id, 1)).toBe(a.id);
    expect(neighbor(order, b.id, -1)).toBe(d.id);
  });
  it("到頭、到尾停住", () => {
    expect(neighbor(order, d.id, -1)).toBe(d.id);
    expect(neighbor(order, c.id, 1)).toBe(c.id);
  });
  it("沒有目前這張或找不到時，從第一張開始", () => {
    expect(neighbor(order, null, 1)).toBe(d.id);
    expect(neighbor(order, "gone", -1)).toBe(d.id);
    expect(neighbor([], null, 1)).toBeNull();
  });
});

describe("3,000 張提醒", () => {
  it("門檻是 3,000 張，到了才提醒", () => {
    expect(WARN_AT).toBe(3000);
    expect(nearLimit(2999)).toBe(false);
    expect(nearLimit(3000)).toBe(true);
    expect(nearLimit(12000)).toBe(true);
  });
});

describe("formatBytes", () => {
  it("用 1000 進位，MB 以上留一位小數", () => {
    expect(formatBytes(0)).toBe("0 KB");
    expect(formatBytes(840)).toBe("1 KB");
    expect(formatBytes(56_400)).toBe("56 KB");
    expect(formatBytes(214_000_000)).toBe("214.0 MB");
    expect(formatBytes(1_520_000_000)).toBe("1.5 GB");
  });
});

describe("照片資訊", () => {
  it("曝光參數照小樣排，缺的略過", () => {
    expect(exposure(photo("x", "2026-01-01T00:00:00", { focal: 28, aperture: 5.6, shutter: "1/500", iso: 200 }))).toBe("28mm f/5.6 1/500 ISO200");
    expect(exposure(photo("x", "2026-01-01T00:00:00", { focal: 35, iso: 100 }))).toBe("35mm ISO100");
    expect(exposure(a)).toBe("");
  });
  it("拍攝時間顯示到分鐘", () => {
    expect(takenLabel(a)).toBe("2026-11-30 16:42");
  });
  it("文章語法", () => {
    expect(photoSyntax(a.id)).toBe(`![](photo:${uid(10)})`);
  });
});

describe("單張大圖的尺寸", () => {
  it("視窗比 1280 寬時用 2048", () => {
    expect(singleSize(1280)).toBe(1280);
    expect(singleSize(1281)).toBe(2048);
  });
});

describe("虛擬捲動", () => {
  it("columnsFor：依寬度算幾欄，至少一欄", () => {
    expect(columnsFor(0)).toBe(1);
    expect(columnsFor(150)).toBe(1);
    expect(columnsFor(800)).toBe(4);
  });

  it("visibleRows：只回傳和可見範圍重疊的列（含前後緩衝）", () => {
    const rows = layoutRows([1, 2, 3, 4, 5, 6, 7, 8].map((n) => photo(`2026113${n % 2}-10000${n}-x`, `2026-11-3${n % 2}T10:00:0${n}`)), 1);
    const all = visibleRows(rows, 100, 0, 10_000, 0);
    expect(all.first).toBe(0);
    expect(all.last).toBe(rows.length - 1);
    expect(all.total).toBe(all.tops[rows.length - 1] + 100);

    const mid = visibleRows(rows, 100, all.tops[4] + 1, 50, 0);
    expect(mid.first).toBe(4);
    expect(mid.last).toBe(4);

    const padded = visibleRows(rows, 100, all.tops[4] + 1, 50, 1);
    expect([padded.first, padded.last]).toEqual([3, 5]);
  });

  it("visibleRows：日期列比照片列矮", () => {
    const rows = layoutRows([a, b], 1);
    const v = visibleRows(rows, 100, 0, 1000, 0);
    expect(v.tops).toEqual([0, 32, 132]);
    expect(v.total).toBe(232);
  });
});

describe("visibleRange：照片條的橫向虛擬捲動", () => {
  it("開頭：看得到的加上前後各 overscan 張", () => {
    expect(visibleRange(1000, 100, 0, 450, 2)).toEqual({ first: 0, last: 6 });
  });
  it("捲到中間", () => {
    expect(visibleRange(1000, 100, 5050, 450, 2)).toEqual({ first: 48, last: 56 });
  });
  it("捲到底不超過最後一張", () => {
    expect(visibleRange(10, 100, 600, 450, 2)).toEqual({ first: 4, last: 9 });
  });
  it("沒有照片", () => {
    expect(visibleRange(0, 100, 0, 450, 2)).toEqual({ first: 0, last: -1 });
  });
  it("還沒量到寬度時一張都不畫", () => {
    expect(visibleRange(1000, 100, 0, 0, 2)).toEqual({ first: 0, last: -1 });
  });
});
