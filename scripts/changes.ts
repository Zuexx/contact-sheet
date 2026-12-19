import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export function readContentPaths(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim().replace(/\/+$/, ""))
    .filter((line) => line !== "");
}

export function contentOnly(changed: string[], contentPaths: string[]): boolean {
  return changed.length > 0 && changed.every((file) => contentPaths.some((path) => file === path || file.startsWith(`${path}/`)));
}

export type CiEvent = {
  event: string;
  ref: string;
  sha: string;
  prBase?: string;
  prHead?: string;
};

export type DiffScope = { kind: "range"; range: string } | { kind: "everything" };

export function diffScope(ci: CiEvent): DiffScope {
  if (ci.event === "pull_request" && ci.prBase && ci.prHead) {
    return { kind: "range", range: `${ci.prBase}...${ci.prHead}` };
  }
  if (ci.event === "push" && ci.ref === "refs/heads/content") {
    return { kind: "range", range: `origin/main...${ci.sha}` };
  }
  return { kind: "everything" };
}

function changedFiles(range: string): string[] {
  return execFileSync("git", ["-c", "core.quotePath=false", "diff", "--name-only", "--no-renames", range], {
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
  })
    .split("\n")
    .filter((line) => line !== "");
}

if (import.meta.main) {
  const readPaths = (name: string) => readContentPaths(readFileSync(resolve(import.meta.dirname, "../.github", name), "utf8"));
  const skipPaths = [...readPaths("content-paths"), ...readPaths("docs-paths")];
  const scope = diffScope({
    event: process.env.EVENT ?? "",
    ref: process.env.REF ?? "",
    sha: process.env.SHA ?? "",
    prBase: process.env.PR_BASE,
    prHead: process.env.PR_HEAD,
  });
  const code = scope.kind === "everything" || !contentOnly(changedFiles(scope.range), skipPaths);
  process.stdout.write(`code=${code}\n`);
}
