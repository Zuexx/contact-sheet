import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countLabel, dayIn, shouldSendView } from "./reaction.ts";

describe("dayIn", () => {
  it("turns the day at midnight Taiwan time", () => {
    assert.equal(dayIn(new Date("2026-12-20T15:59:59Z"), "Asia/Taipei"), "2026-12-20");
    assert.equal(dayIn(new Date("2026-12-20T16:00:00Z"), "Asia/Taipei"), "2026-12-21");
  });
});

describe("shouldSendView", () => {
  it("sends once a day", () => {
    assert.equal(shouldSendView(null, "2026-12-20"), true);
    assert.equal(shouldSendView("2026-12-20", "2026-12-20"), false);
    assert.equal(shouldSendView("2026-12-19", "2026-12-20"), true);
  });
});

describe("countLabel", () => {
  it("shows nothing for zero", () => {
    assert.equal(countLabel(0), null);
    assert.equal(countLabel(1), "被圈 1 次");
    assert.equal(countLabel(23), "被圈 23 次");
  });
});
