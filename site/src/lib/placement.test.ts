import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LANDSCAPE_PLACEMENTS, PORTRAIT_PLACEMENTS, placementFor, type Placement } from "./placement.ts";

const landscapeChoices: readonly Placement[] = LANDSCAPE_PLACEMENTS;
const portraitChoices: readonly Placement[] = PORTRAIT_PLACEMENTS;
const ids = Array.from({ length: 200 }, (_, i) => `${i.toString(16).padStart(8, "0")}-4d5e-4f60-8a7b-9c0d1e2f3a4b`);

describe("placementFor", () => {
  it("gives the same photo the same placement every build", () => {
    const p = { id: "210372c1-3f23-42d8-aa34-533fbbd968b3", width: 4352, height: 3264 };
    assert.equal(placementFor(p), placementFor({ ...p }));
  });

  it("only gives landscape photos the landscape placements", () => {
    for (const id of ids) assert.ok(landscapeChoices.includes(placementFor({ id, width: 3000, height: 2000 })));
  });

  it("only gives portrait photos the portrait placements", () => {
    for (const id of ids) assert.ok(portraitChoices.includes(placementFor({ id, width: 2000, height: 3000 })));
  });

  it("uses every placement across many photos", () => {
    const landscape = new Set(ids.map((id) => placementFor({ id, width: 3000, height: 2000 })));
    const portrait = new Set(ids.map((id) => placementFor({ id, width: 2000, height: 3000 })));
    assert.deepEqual([...landscape].sort(), [...LANDSCAPE_PLACEMENTS].sort());
    assert.deepEqual([...portrait].sort(), [...PORTRAIT_PLACEMENTS].sort());
  });
});
