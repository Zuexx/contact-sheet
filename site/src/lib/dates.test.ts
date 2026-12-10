import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseFrontmatter } from "@astrojs/internal-helpers/frontmatter";
import cases from "./dates.cases.json" with { type: "json" };
import site from "../data/site.json" with { type: "json" };
import { fmtPostDate } from "./dates.ts";

describe("fmtPostDate", () => {
  for (const c of cases) {
    it(`${c.date} in ${c.timeZone} is ${c.label}`, () => {
      assert.equal(fmtPostDate(new Date(c.date), c.timeZone), c.label);
    });
  }

  it("goes from the file text through Astro's frontmatter parser to the label", () => {
    for (const c of cases.filter((c) => c.timeZone === site.timeZone)) {
      const { frontmatter } = parseFrontmatter(`---\ntitle: t\ndate: ${c.date}\n---\n\nbody\n`);
      const date = new Date(frontmatter.date as string | Date);
      assert.equal(fmtPostDate(date, site.timeZone), c.label, c.date);
    }
  });

  it("the site's time zone is Taipei", () => {
    assert.equal(site.timeZone, "Asia/Taipei");
  });
});
