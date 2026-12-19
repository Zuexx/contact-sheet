import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dateRange, groupSeries, UNKNOWN } from "./series.ts";

const shot = (id: string, taken: string, series?: string) => ({ id, taken, ...(series ? { series } : {}) });

const taiwan = { slug: "taiwan", name: "台灣各縣市" };
const posters = { slug: "posters", name: "Posters" };

describe("groupSeries", () => {
  it("puts the series with the newest render first", () => {
    const groups = groupSeries(
      [shot("a", "2026-12-16T10:00:00", "taiwan"), shot("b", "2026-12-18T10:00:00", "posters"), shot("c", "2026-12-17T10:00:00", "taiwan")],
      [taiwan, posters],
    );
    assert.deepEqual(groups.map((g) => g.slug), ["posters", "taiwan"]);
  });

  it("keeps Unknown last even when it holds the newest render", () => {
    const groups = groupSeries([shot("a", "2026-12-16T10:00:00", "taiwan"), shot("u", "2026-12-20T10:00:00")], [taiwan]);
    assert.deepEqual(groups.map((g) => [g.slug, g.name]), [["taiwan", "台灣各縣市"], [UNKNOWN, "Unknown"]]);
  });

  it("hides a series without renders and has no Unknown group without unsorted renders", () => {
    const groups = groupSeries([shot("a", "2026-12-16T10:00:00", "taiwan")], [taiwan, posters]);
    assert.deepEqual(groups.map((g) => g.slug), ["taiwan"]);
  });

  it("lists each group newest first whatever the input order", () => {
    const [group] = groupSeries(
      [shot("old", "2026-12-16T10:00:00", "taiwan"), shot("new", "2026-12-19T10:00:00", "taiwan"), shot("mid", "2026-12-17T10:00:00", "taiwan")],
      [taiwan],
    );
    assert.deepEqual(group?.list.map((p) => p.id), ["new", "mid", "old"]);
  });

  it("uses the cover when it is in the group, otherwise the newest render", () => {
    const list = [
      shot("old", "2026-12-16T10:00:00", "taiwan"),
      shot("new", "2026-12-19T10:00:00", "taiwan"),
      shot("other", "2026-12-18T10:00:00", "posters"),
    ];
    const coverOf = (cover?: string) => groupSeries(list, [{ ...taiwan, ...(cover ? { cover } : {}) }, posters]).find((g) => g.slug === "taiwan")?.cover.id;
    assert.equal(coverOf("old"), "old");
    assert.equal(coverOf(), "new");
    assert.equal(coverOf("other"), "new");
    assert.equal(coverOf("gone"), "new");
  });

  it("gives Unknown its newest render as cover", () => {
    const groups = groupSeries([shot("u1", "2026-12-16T10:00:00"), shot("u2", "2026-12-17T10:00:00")], []);
    assert.equal(groups[0]?.cover.id, "u2");
  });
});

describe("dateRange", () => {
  it("writes a single day once", () => {
    assert.equal(dateRange([{ taken: "2026-12-16T10:00:00" }, { taken: "2026-12-16T23:00:00" }]), "2026.12.16");
  });

  it("writes oldest to newest across days", () => {
    assert.equal(dateRange([{ taken: "2026-12-19T10:00:00" }, { taken: "2026-12-16T10:00:00" }, { taken: "2026-12-17T10:00:00" }]), "2026.12.16 – 2026.12.19");
  });
});
