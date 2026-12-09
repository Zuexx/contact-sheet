import { describe, expect, it } from "vitest";
import type { Candidate, ImportEvent } from "./ipc/bindings";
import { defaultChoices, importButton, jobsFor, outcomeOf, sourceLabel, tallyEvents } from "./importPlan";

const fresh: Candidate = { kind: "New", source: "/p/R1.JPG", id: "20261130-164210-r1" };
const fresh2: Candidate = { kind: "New", source: "/p/R2.JPG", id: "20261130-165502-r2" };
const dup: Candidate = { kind: "Duplicate", source: "/p/D1.JPG", id: "20261121-183305-d1", imported: "2026-12-01" };
const dup2: Candidate = { kind: "Duplicate", source: "/p/D2.JPG", id: "20261121-184120-d2", imported: "2026-12-01" };
const twin: Candidate = { kind: "DuplicateInBatch", source: "/q/R1.JPG", id: "20261130-164210-r1" };
const heic: Candidate = { kind: "Unsupported", source: "/p/IMG.HEIC", reason: "不支援的格式" };
const all = [fresh, fresh2, dup, dup2, twin, heic];

describe("defaultChoices", () => {
  it("已經匯入過的預設略過", () => {
    expect(defaultChoices(all)).toEqual({ [dup.source]: "skip", [dup2.source]: "skip" });
  });
});

describe("jobsFor", () => {
  it("新照片都匯入；已匯入過的只有選取代的才匯入；同批重複和不支援的不匯入", () => {
    const choices = { ...defaultChoices(all), [dup2.source]: "replace" as const };
    expect(jobsFor(all, choices)).toEqual([
      { source: fresh.source, mode: "New" },
      { source: fresh2.source, mode: "New" },
      { source: dup2.source, mode: "Replace" },
    ]);
  });
});

describe("importButton：「匯入 N 張」", () => {
  it("新照片加上選取代的", () => {
    expect(importButton(all, defaultChoices(all))).toEqual({ count: 2, enabled: true });
    expect(importButton(all, { [dup.source]: "replace", [dup2.source]: "replace" })).toEqual({ count: 4, enabled: true });
  });
  it("全部都已經匯入過、都略過時不能按", () => {
    expect(importButton([dup, dup2, heic], defaultChoices([dup, dup2, heic]))).toEqual({ count: 0, enabled: false });
  });
  it("空的", () => {
    expect(importButton([], {})).toEqual({ count: 0, enabled: false });
  });
});

describe("sourceLabel", () => {
  it("一個資料夾：顯示它", () => {
    expect(sourceLabel(["/Users/me/Pictures/2026-11"])).toBe("/Users/me/Pictures/2026-11");
  });
  it("同一個資料夾的幾個檔案：顯示資料夾", () => {
    expect(sourceLabel(["/Users/me/Pictures/a.jpg", "/Users/me/Pictures/b.jpg"])).toBe("/Users/me/Pictures");
  });
  it("不同資料夾：共同的上層", () => {
    expect(sourceLabel(["/Users/me/Pictures/x/a.jpg", "/Users/me/Pictures/y/b.jpg"])).toBe("/Users/me/Pictures");
  });
  it("Windows 路徑", () => {
    expect(sourceLabel(["C:\\Photos\\a.jpg", "C:\\Photos\\b.jpg"])).toBe("C:\\Photos");
  });
  it("沒有", () => {
    expect(sourceLabel([])).toBe("");
  });
});

describe("進度", () => {
  const done: ImportEvent = { kind: "Done", source: fresh.source, id: fresh.id };
  const failed: ImportEvent = { kind: "Failed", source: fresh2.source, reason: "壞掉的檔案" };

  it("tallyEvents：完成幾張、失敗幾張", () => {
    expect(tallyEvents([done, failed])).toEqual({ finished: 2, ok: 1, failed: 1 });
    expect(tallyEvents([])).toEqual({ finished: 0, ok: 0, failed: 0 });
  });

  it("outcomeOf：每個來源最後的結果", () => {
    const events = [done, failed];
    expect(outcomeOf(events, fresh.source)).toEqual(done);
    expect(outcomeOf(events, fresh2.source)).toEqual(failed);
    expect(outcomeOf(events, dup.source)).toBeNull();
  });
});
