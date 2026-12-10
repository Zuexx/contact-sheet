import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { gridSrcset } from "./grid.ts";

const ID = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";

describe("gridSrcset", () => {
  it("stops at 960 so a 3x phone does not pick 1280 for a grid cell", () => {
    assert.equal(
      gridSrcset({ id: ID, sizes: [640, 960, 1280, 2048] }),
      `/photos/${ID}/640.webp 640w, /photos/${ID}/960.webp 960w`,
    );
  });

  it("keeps the only size of a small photo", () => {
    assert.equal(gridSrcset({ id: ID, sizes: [640] }), `/photos/${ID}/640.webp 640w`);
  });
});
