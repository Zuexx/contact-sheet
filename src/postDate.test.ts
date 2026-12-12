import { afterEach, describe, expect, it } from "vitest";
import cases from "../site/src/lib/dates.cases.json";
import { fromLocalInput, typedDate, postDateLabel, stampDate, toLocalInput } from "./postDate";

const originalTz = process.env.TZ;
function inZone<T>(tz: string, run: () => T): T {
  process.env.TZ = tz;
  return run();
}
afterEach(() => {
  process.env.TZ = originalTz;
});

describe("stampDate：寫進 frontmatter 的日期帶電腦的時區", () => {
  it("台灣", () => {
    expect(inZone("Asia/Taipei", () => stampDate(new Date(2026, 11, 10, 14, 30, 59)))).toBe("2026-12-10T14:30+08:00");
  });
  it("東京", () => {
    expect(inZone("Asia/Tokyo", () => stampDate(new Date(2026, 11, 10, 9, 5)))).toBe("2026-12-10T09:05+09:00");
  });
  it("紐約冬令", () => {
    expect(inZone("America/New_York", () => stampDate(new Date(2026, 11, 10, 14, 30)))).toBe("2026-12-10T14:30-05:00");
  });
  it("紐約夏令", () => {
    expect(inZone("America/New_York", () => stampDate(new Date(2026, 6, 4, 8, 0)))).toBe("2026-07-04T08:00-04:00");
  });
  it("UTC 寫成 +00:00", () => {
    expect(inZone("UTC", () => stampDate(new Date(2026, 0, 1, 0, 0)))).toBe("2026-01-01T00:00+00:00");
  });
  it("半小時時區", () => {
    expect(inZone("Asia/Kolkata", () => stampDate(new Date(2026, 0, 1, 0, 0)))).toBe("2026-01-01T00:00+05:30");
  });
  it("寫出來的字串換回同一個時刻（分鐘）", () => {
    inZone("America/New_York", () => {
      const at = new Date(2026, 2, 8, 3, 15);
      expect(new Date(stampDate(at)).getTime()).toBe(at.getTime());
    });
  });
});

describe("toLocalInput：給 datetime-local 用的電腦時間", () => {
  it("同時區照原樣", () => {
    expect(inZone("Asia/Taipei", () => toLocalInput("2026-12-10T14:30+08:00"))).toBe("2026-12-10T14:30");
  });
  it("別的時區換成電腦的時間（同一個時刻）", () => {
    expect(inZone("Asia/Taipei", () => toLocalInput("2026-12-11T00:30+09:00"))).toBe("2026-12-10T23:30");
  });
  it("有秒、有 Z", () => {
    expect(inZone("Asia/Taipei", () => toLocalInput("2026-12-10T06:30:00Z"))).toBe("2026-12-10T14:30");
  });
  it("只有日期當成 UTC 午夜（和網站一樣）", () => {
    expect(inZone("Asia/Taipei", () => toLocalInput("2026-12-05"))).toBe("2026-12-05T08:00");
  });
  it.each(["", "昨天", "2026/12/10", "2026-13-01", "2026-12-10 14:30", "2026-12-10T25:00+08:00", "12-10-2026"])("認不得 %j", (s) => {
    expect(toLocalInput(s)).toBeNull();
  });
});

describe("fromLocalInput：datetime-local 的值換成 frontmatter 日期", () => {
  it("帶電腦的時區", () => {
    expect(inZone("Asia/Taipei", () => fromLocalInput("2020-01-20T00:37"))).toBe("2020-01-20T00:37+08:00");
  });
  it("年份打到一半（0002）照樣接受，不打斷輸入", () => {
    expect(inZone("Asia/Taipei", () => fromLocalInput("0002-01-20T00:37"))).toMatch(/^0002-01-20T00:37[+-]/);
  });
  it.each(["202020-01-20T00:37", "20201-01-20T00:37", "", "2020-01-20", "2020-13-01T00:00", "2020-01-20T24:00"])("WebView2 打到一半的值不寫進檔案：%j", (s) => {
    expect(fromLocalInput(s)).toBeNull();
  });
});

describe("postDateLabel：和網站 fmtPostDate 同一組案例", () => {
  it.each(cases)("$date 在 $timeZone 是 $label", ({ date, timeZone, label }) => {
    expect(postDateLabel(date, timeZone)).toBe(label);
  });
  it("讀不懂的日期照原樣顯示", () => {
    expect(postDateLabel("昨天", "Asia/Taipei")).toBe("昨天");
  });
});

describe("typedDate：認不得的日期改字時，打完整才算數", () => {
  it("完整日期時間加時區：收下", () => {
    expect(typedDate("2020-01-20T00:37+08:00")).toBe("2020-01-20T00:37+08:00");
    expect(typedDate(" 2026-12-10T14:30-05:00 ")).toBe("2026-12-10T14:30-05:00");
  });

  it("打到一半：不收，免得欄位中途換成日期選擇器", () => {
    for (const partial of ["2", "2020", "2020-01-20", "2020-01-20T00:37", "2020-01-20T00:37+08", "2020-01-20T00:37+08:0"]) {
      expect(typedDate(partial)).toBeNull();
    }
  });

  it("不存在的日期時間：不收", () => {
    expect(typedDate("2020-13-01T00:00+08:00")).toBeNull();
    expect(typedDate("2020-01-20T24:00+08:00")).toBeNull();
    expect(typedDate("0NaN-NaN-NaNTNaN:NaN+NaN:NaN")).toBeNull();
  });
});
