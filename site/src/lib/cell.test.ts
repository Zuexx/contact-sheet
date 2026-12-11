import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { cellMeta, frameDigits } from "./cell.ts";

describe("cellMeta", () => {
  it("joins the date and cameras", () => {
    assert.equal(cellMeta("2008.01.20", ["X100V", "GR III"]), "2008.01.20 · X100V / GR III");
  });

  it("has no trailing dot when there are no cameras", () => {
    assert.equal(cellMeta("2008.01.20", []), "2008.01.20");
  });
});

describe("frameDigits", () => {
  it("keeps the frame number without the edge letter", () => {
    assert.equal(frameDigits("01A"), "01");
    assert.equal(frameDigits("124A"), "124");
    assert.equal(frameDigits("07"), "07");
  });
});
