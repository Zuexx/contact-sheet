import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { tempDirs } from "../e2e/temp-dirs.ts";

const tempDir = tempDirs(afterAll);

const SUBPROCESS_TIMEOUT_MS = 30_000;

const ROOT = resolve(__dirname, "..");
const HOOK = resolve(ROOT, ".githooks/pre-commit");

function fakePnpmBin(script: string): string {
  const bin = tempDir("githooks-bin-");
  writeFileSync(join(bin, "pnpm"), `#!/bin/sh\n${script}\n`);
  chmodSync(join(bin, "pnpm"), 0o755);
  return bin;
}

function runHookWithFakePnpm(env: Record<string, string>) {
  const bin = fakePnpmBin('env | grep "^GIT_" || true');
  return execFileSync("sh", [HOOK], {
    cwd: ROOT,
    encoding: "utf8",
    env: { PATH: `${bin}:${process.env.PATH ?? ""}`, ...env },
  });
}

function envWithoutGit(): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")));
}

function repoWithHook() {
  const repo = tempDir("githooks-repo-");
  const bin = fakePnpmBin('echo "pnpm check 跑了" >&2; exit 1');
  const env = {
    ...envWithoutGit(),
    PATH: `${bin}:${process.env.PATH ?? ""}`,
    GIT_AUTHOR_NAME: "t",
    GIT_AUTHOR_EMAIL: "t@example.com",
    GIT_COMMITTER_NAME: "t",
    GIT_COMMITTER_EMAIL: "t@example.com",
  };
  const git = (...args: string[]) => spawnSync("git", args, { cwd: repo, env, encoding: "utf8" });
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), text);
  };
  git("init", "-q", "-b", "main");
  cpSync(resolve(ROOT, ".githooks"), join(repo, ".githooks"), { recursive: true });
  cpSync(resolve(ROOT, ".github/content-paths"), join(repo, ".github/content-paths"));
  cpSync(resolve(ROOT, ".github/docs-paths"), join(repo, ".github/docs-paths"));
  write("src/App.tsx", "export {};\n");
  git("add", "-A");
  git("commit", "-q", "--no-verify", "-m", "init");
  git("config", "core.hooksPath", ".githooks");
  return { git, write };
}

describe("pre-commit", { timeout: SUBPROCESS_TIMEOUT_MS }, () => {
  it("不把 git 給 hook 的 repo 變數傳給 pnpm check，測試裡的 git 才不會打到這個 repo", () => {
    const out = runHookWithFakePnpm({ GIT_DIR: "/somewhere/.git", GIT_INDEX_FILE: "/somewhere/.git/index", GIT_WORK_TREE: "/somewhere" });
    expect(out).not.toMatch(/^GIT_(DIR|INDEX_FILE|WORK_TREE)=/m);
  });

  it("只有照片和文章的 commit 不跑 pnpm check（app 發布時沒有 Node）", () => {
    const { git, write } = repoWithHook();
    write("site/src/data/photos/a.json", "{}\n");
    write("site/public/photos/a/640.webp", "x");
    write("site/src/content/posts/東京.md", "---\n---\n");
    git("add", "-A");
    const result = git("commit", "-m", "新增 1 張照片");
    expect(result.stderr).not.toContain("pnpm check 跑了");
    expect(result.status).toBe(0);
  });

  it("只改主題清單的 commit 不跑 pnpm check，名稱像它的別的檔照舊跑", () => {
    const { git, write } = repoWithHook();
    write("site/src/data/series.json", "[]\n");
    git("add", "-A");
    const only = git("commit", "-m", "更新主題");
    expect(only.stderr).not.toContain("pnpm check 跑了");
    expect(only.status).toBe(0);
    write("site/src/data/series.jsonx", "[]\n");
    git("add", "-A");
    const lookalike = git("commit", "-m", "像主題清單");
    expect(lookalike.stderr).toContain("pnpm check 跑了");
    expect(lookalike.status).not.toBe(0);
  });

  it("content-paths 是 CRLF（Windows 的 autocrlf 取出來會這樣）也認得", () => {
    const { git, write } = repoWithHook();
    write(".github/content-paths", "site/src/data/photos\r\nsite/public/photos\r\nsite/src/content/posts\r\n");
    git("add", "-A");
    git("commit", "-q", "--no-verify", "-m", "crlf");
    write("site/src/content/posts/a.md", "---\n---\n");
    git("add", "-A");
    const result = git("commit", "-m", "文章");
    expect(result.stderr).not.toContain("pnpm check 跑了");
    expect(result.status).toBe(0);
  });

  it("只改文件、交接、計畫的 commit 不跑 pnpm check，混到程式照舊跑", () => {
    const { git, write } = repoWithHook();
    write("docs/plans/a.md", "# a\n");
    write("HANDOFF.md", "# h\n");
    write("PLAN.md", "# p\n");
    git("add", "-A");
    const docs = git("commit", "-m", "計畫");
    expect(docs.stderr).not.toContain("pnpm check 跑了");
    expect(docs.status).toBe(0);
    write("HANDOFF.md", "# h2\n");
    write("src/App.tsx", "export const b = 2;\n");
    git("add", "-A");
    const mixed = git("commit", "-m", "混在一起");
    expect(mixed.stderr).toContain("pnpm check 跑了");
    expect(mixed.status).not.toBe(0);
  });

  it("混到其他檔案就照舊跑 pnpm check", () => {
    const { git, write } = repoWithHook();
    write("site/src/content/posts/a.md", "---\n---\n");
    write("src/App.tsx", "export const a = 1;\n");
    git("add", "-A");
    const result = git("commit", "-m", "混在一起");
    expect(result.stderr).toContain("pnpm check 跑了");
    expect(result.status).not.toBe(0);
  });

  it("把程式檔搬進內容資料夾也算動到程式", () => {
    const { git, write } = repoWithHook();
    write("site/src/content/posts/a.md", "---\n---\n");
    git("add", "-A");
    git("commit", "-q", "--no-verify", "-m", "文章");
    expect(git("mv", "src/App.tsx", "site/src/content/posts/App.md").status).toBe(0);
    const result = git("commit", "-m", "搬檔");
    expect(result.stderr).toContain("pnpm check 跑了");
  });

  it("事先 stage 了別的檔案時，commit --only 內容資料夾照樣不跑 pnpm check", () => {
    const { git, write } = repoWithHook();
    write("src/App.tsx", "export const a = 1;\n");
    write("site/src/content/posts/a.md", "---\n---\n");
    git("add", "-A");
    const result = git("commit", "-m", "發布", "--only", "--", "site/src/content/posts");
    expect(result.stderr).not.toContain("pnpm check 跑了");
    expect(result.status).toBe(0);
    expect(git("diff", "--cached", "--name-only").stdout.trim()).toBe("src/App.tsx");
  });
});
