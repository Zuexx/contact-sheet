import { describe, expect, it } from "vitest";
import { notesList, progressText, CHANGES_HEADING } from "./update";

describe("notesList", () => {
  it("takes only the bullet lines under the changes heading", () => {
    const body = ["## 第一次安裝", "- 下載 .dmg", "", `## 這一版的變更 ${CHANGES_HEADING}`, "", "- 修正 A", "- 新增 B", "其他文字"].join("\n");
    expect(notesList(body)).toEqual(["修正 A", "新增 B"]);
  });

  it("falls back to every bullet when there is no heading", () => {
    expect(notesList("- a\n- b")).toEqual(["a", "b"]);
  });

  it("is empty for missing notes", () => {
    expect(notesList(null)).toEqual([]);
    expect(notesList("")).toEqual([]);
  });
});

describe("progressText", () => {
  it("shows done and total in MB", () => {
    expect(progressText(512 * 1024, 1024 * 1024)).toBe("下載中 0.5 / 1.0 MB");
  });

  it("shows only done when the size is unknown", () => {
    expect(progressText(3 * 1048576, null)).toBe("下載中 3.0 MB");
  });
});
