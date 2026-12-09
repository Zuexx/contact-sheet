import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export function readContentPaths(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim().replace(/\/+$/, ""))
    .filter((line) => line !== "");
}

export function contentOnly(changed: string[], contentPaths: string[]): boolean {
  return changed.length > 0 && changed.every((file) => contentPaths.some((dir) => file.startsWith(`${dir}/`)));
}

if (import.meta.main) {
  const contentPaths = readContentPaths(readFileSync(resolve(import.meta.dirname, "../.github/content-paths"), "utf8"));
  const changed = readFileSync(0, "utf8")
    .split("\n")
    .filter((line) => line !== "");
  process.stdout.write(`code=${!contentOnly(changed, contentPaths)}\n`);
}
