import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { singlePageIds } from "./singles.ts";

describe("singlePageIds", () => {
  it("lists every camera photo and every render in a series, sorted, once", () => {
    const frames = [{ id: "c" }, { id: "a" }];
    const groups = [{ list: [{ id: "d" }, { id: "b" }] }, { list: [{ id: "e" }] }];
    assert.deepEqual(singlePageIds(frames, groups), ["a", "b", "c", "d", "e"]);
  });

  it("is empty without photos", () => {
    assert.deepEqual(singlePageIds([], []), []);
  });
});
