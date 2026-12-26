import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { tempDirs } from "../e2e/temp-dirs.ts";
import { contentOnly, diffScope, readContentPaths } from "./changes.ts";

const tempDir = tempDirs(afterAll);

const SUBPROCESS_TIMEOUT_MS = 30_000;

const ROOT = resolve(__dirname, "..");
const CONTENT = readContentPaths(readFileSync(resolve(ROOT, ".github/content-paths"), "utf8"));
const DOCS = readContentPaths(readFileSync(resolve(ROOT, ".github/docs-paths"), "utf8"));
const SKIP = [...CONTENT, ...DOCS];

function git(repo: string, ...args: string[]): string {
  return execFileSync("git", args, {
    cwd: repo,
    encoding: "utf8",
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "t",
      GIT_AUTHOR_EMAIL: "t@example.com",
      GIT_COMMITTER_NAME: "t",
      GIT_COMMITTER_EMAIL: "t@example.com",
    },
  }).trim();
}

function commitFiles(repo: string, files: string[]): string {
  for (const file of files) {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), `${file} ${Math.random()}\n`);
  }
  git(repo, "add", "-A");
  git(repo, "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "c");
  return git(repo, "rev-parse", "HEAD");
}

function newRepo(): string {
  const repo = tempDir("changes-repo-");
  git(repo, "init", "-q");
  return repo;
}

function codeOutput(repo: string, env: Record<string, string>): string {
  return execFileSync("node", [resolve(__dirname, "changes.ts")], {
    cwd: repo,
    encoding: "utf8",
    env: { PATH: process.env.PATH ?? "", ...env },
  });
}

describe("contentOnly", () => {
  it("只動照片和文章算純內容", () => {
    expect(
      contentOnly(
        [
          "site/src/data/photos/6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b.json",
          "site/public/photos/6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b/640.webp",
          "site/src/content/posts/first.md",
        ],
        CONTENT,
      ),
    ).toBe(true);
  });

  it("混到程式就不是", () => {
    expect(contentOnly(["site/src/content/posts/first.md", "src/App.tsx"], CONTENT)).toBe(false);
  });

  it("沒有改動的檔案時不算純內容，照常跑完整檢查", () => {
    expect(contentOnly([], CONTENT)).toBe(false);
  });

  it("名稱開頭相同的別的資料夾不算", () => {
    expect(contentOnly(["site/src/data/photos-old/a.json"], CONTENT)).toBe(false);
    expect(contentOnly(["site/src/data/photos.json"], CONTENT)).toBe(false);
  });

  it("主題清單這個檔算純內容，名稱開頭相同的別的檔不算", () => {
    expect(contentOnly(["site/src/data/series.json"], CONTENT)).toBe(true);
    expect(contentOnly(["site/src/data/series.json", "site/src/data/photos/a.json"], CONTENT)).toBe(true);
    expect(contentOnly(["site/src/data/series.jsonx"], CONTENT)).toBe(false);
    expect(contentOnly(["site/src/data/series.json.bak"], CONTENT)).toBe(false);
  });

  it("只動文件、交接、計畫也不跑程式測試，混到程式就跑", () => {
    expect(contentOnly(["docs/plans/2026-12-20-reaction.md", "HANDOFF.md", "PLAN.md", "design/reaction.html"], SKIP)).toBe(true);
    expect(contentOnly(["HANDOFF.md", "site/src/content/posts/first.md"], SKIP)).toBe(true);
    expect(contentOnly(["HANDOFF.md", "src/App.tsx"], SKIP)).toBe(false);
    expect(contentOnly(["docs-old/a.md"], SKIP)).toBe(false);
    expect(contentOnly(["src/README.md"], SKIP)).toBe(false);
  });

  it("git 加了引號的路徑不算，寧可多跑檢查", () => {
    expect(contentOnly(['"site/src/content/posts/\\346\\235\\261.md"'], CONTENT)).toBe(false);
  });
});

describe("readContentPaths", () => {
  it("一行一個路徑，略過空行和結尾斜線", () => {
    expect(readContentPaths("a/b\n\nc/d/\n")).toEqual(["a/b", "c/d"]);
  });

  it("content-paths 就是照片 JSON、照片圖檔、文章三個資料夾和主題清單", () => {
    expect(CONTENT).toEqual(["site/src/data/photos", "site/public/photos", "site/src/content/posts", "site/src/data/series.json"]);
  });
});

describe("docs-paths", () => {
  it("只列文件，不含程式、設定和 CI", () => {
    expect(DOCS).toEqual(["docs", "design", "site/docs", "PLAN.md", "HANDOFF.md", "README.md", "CLAUDE.md", "site/README.md", "site/AGENTS.md"]);
  });
});

describe("diffScope", () => {
  it("PR 比 base 和 head 的共同祖先", () => {
    expect(diffScope({ event: "pull_request", ref: "refs/pull/3/merge", sha: "m", prBase: "b", prHead: "h" })).toEqual({
      kind: "range",
      range: "b...h",
    });
  });

  it("push content 比 origin/main", () => {
    expect(diffScope({ event: "push", ref: "refs/heads/content", sha: "s" })).toEqual({
      kind: "range",
      range: "origin/main...s",
    });
  });

  it("push main 一律全測：前一次 run 被取消時，只看這次的範圍會漏掉前一個程式 commit", () => {
    expect(diffScope({ event: "push", ref: "refs/heads/main", sha: "s" })).toEqual({ kind: "everything" });
  });

  it("PR 缺 sha 時全測", () => {
    expect(diffScope({ event: "pull_request", ref: "refs/pull/3/merge", sha: "m" })).toEqual({ kind: "everything" });
  });
});

describe("CLI", { timeout: SUBPROCESS_TIMEOUT_MS }, () => {
  it("PR 只動內容印 code=false，混到程式印 code=true", () => {
    const repo = newRepo();
    const base = commitFiles(repo, ["src/App.tsx"]);
    const contentHead = commitFiles(repo, ["site/src/content/posts/first.md"]);
    const codeHead = commitFiles(repo, ["src/App.tsx"]);
    expect(codeOutput(repo, { EVENT: "pull_request", PR_BASE: base, PR_HEAD: contentHead, SHA: contentHead })).toBe(
      "code=false\n",
    );
    expect(codeOutput(repo, { EVENT: "pull_request", PR_BASE: base, PR_HEAD: codeHead, SHA: codeHead })).toBe(
      "code=true\n",
    );
  });

  it("PR 只動文件印 code=false", () => {
    const repo = newRepo();
    const base = commitFiles(repo, ["src/App.tsx"]);
    const docsHead = commitFiles(repo, ["docs/plans/a.md", "HANDOFF.md"]);
    expect(codeOutput(repo, { EVENT: "pull_request", PR_BASE: base, PR_HEAD: docsHead, SHA: docsHead })).toBe("code=false\n");
  });

  it("main 上先程式後純內容、前一次 run 被取消，這次照樣全測", () => {
    const repo = newRepo();
    commitFiles(repo, ["README.md"]);
    commitFiles(repo, ["src/App.tsx"]);
    const contentOnlyCommit = commitFiles(repo, ["site/src/content/posts/first.md"]);
    expect(codeOutput(repo, { EVENT: "push", REF: "refs/heads/main", SHA: contentOnlyCommit })).toBe("code=true\n");
  });

  it("PR 沒有改動任何檔案時全測", () => {
    const repo = newRepo();
    const head = commitFiles(repo, ["src/App.tsx"]);
    expect(codeOutput(repo, { EVENT: "pull_request", PR_BASE: head, PR_HEAD: head, SHA: head })).toBe("code=true\n");
  });
});
