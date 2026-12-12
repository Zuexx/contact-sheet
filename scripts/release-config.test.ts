import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CHANGES_HEADING } from "../src/update";

const ROOT = resolve(__dirname, "..");
const read = (p: string) => readFileSync(resolve(ROOT, p), "utf8");
const conf = JSON.parse(read("src-tauri/tauri.conf.json"));
const workflow = read(".github/workflows/release.yml");

describe("release and auto-update stay in step", () => {
  it("the app reads latest.json from this repo's newest full release", () => {
    expect(conf.plugins.updater.endpoints).toEqual(["https://github.com/Zuexx/contact-sheet/releases/latest/download/latest.json"]);
    expect(conf.bundle.createUpdaterArtifacts).toBe(true);
    expect(conf.plugins.updater.pubkey).toMatch(/^[A-Za-z0-9+/=]{100,}$/);
  });

  it("releases are full releases, because releases/latest skips pre-releases", () => {
    expect(workflow).toMatch(/^\s*prerelease: false$/m);
    expect(workflow).not.toMatch(/prerelease: true/);
    expect(workflow).toMatch(/^\s*releaseDraft: false$/m);
  });

  it("the workflow signs updates and builds both platforms", () => {
    expect(workflow).toContain("TAURI_SIGNING_PRIVATE_KEY: ${{ secrets.TAURI_SIGNING_PRIVATE_KEY }}");
    expect(workflow).toContain("universal-apple-darwin");
    expect(workflow).toContain("windows-latest");
  });

  it("the release notes heading is the one the update dialog looks for", () => {
    expect(workflow).toMatch(new RegExp(`echo '## .*${CHANGES_HEADING}'`));
  });
});
