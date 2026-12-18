import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { focusPosition } from "./focus.ts";

describe("focusPosition", () => {
  it("uses the photo's focus", () => {
    assert.equal(focusPosition({ focus: { x: 30, y: 15 } }), "30% 15%");
  });

  it("leans toward the top when the photo has none, so portraits keep the face", () => {
    assert.equal(focusPosition({}), "50% 20%");
  });
});
