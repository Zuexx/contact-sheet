import { describe, expect, it } from "vitest";
import { DEFAULT_FOCUS, focusAt, objectPosition, showsWholePhoto } from "./focus";

const box = { left: 100, top: 50, width: 200, height: 400 };

describe("focusAt", () => {
  it("turns a click into whole percents of the photo", () => {
    expect(focusAt(box, 200, 130)).toEqual({ x: 50, y: 20 });
    expect(focusAt(box, 133.3, 50)).toEqual({ x: 17, y: 0 });
  });

  it("keeps clicks on the edge inside the photo", () => {
    expect(focusAt(box, 90, 470)).toEqual({ x: 0, y: 100 });
    expect(focusAt(box, 301, 10)).toEqual({ x: 100, y: 0 });
  });

  it("gives the default for an empty box", () => {
    expect(focusAt({ left: 0, top: 0, width: 0, height: 0 }, 5, 5)).toEqual(DEFAULT_FOCUS);
  });
});

describe("objectPosition", () => {
  it("uses the photo's focus, or the site's default", () => {
    expect(objectPosition({ x: 30, y: 15 })).toBe("30% 15%");
    expect(objectPosition(undefined)).toBe("50% 20%");
  });
});

describe("showsWholePhoto", () => {
  it("is true only when the 3:2 cell crops nothing", () => {
    expect(showsWholePhoto({ width: 3000, height: 2000 })).toBe(true);
    expect(showsWholePhoto({ width: 6000, height: 4000 })).toBe(true);
    expect(showsWholePhoto({ width: 2176, height: 3840 })).toBe(false);
    expect(showsWholePhoto({ width: 3840, height: 2160 })).toBe(false);
  });
});
