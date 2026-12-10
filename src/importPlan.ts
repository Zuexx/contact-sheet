import type { Candidate, ImportEvent, ImportJob } from "./ipc/bindings";

export type Choice = "import" | "skip" | "replace";
export type Choices = Readonly<Record<string, Choice>>;

export function defaultChoices(candidates: readonly Candidate[]): Record<string, Choice> {
  return Object.fromEntries(candidates.flatMap((c): [string, Choice][] => {
    switch (c.kind) {
      case "New": return [[c.source, "import"]];
      case "Duplicate": return [[c.source, "skip"]];
      case "DuplicateInBatch":
      case "Unsupported": return [];
      default: {
        const _exhaustive: never = c;
        return _exhaustive;
      }
    }
  }));
}

export function jobsFor(candidates: readonly Candidate[], choices: Choices): ImportJob[] {
  return candidates.flatMap((c): ImportJob[] => {
    switch (c.kind) {
      case "New": return choices[c.source] === "skip" ? [] : [{ source: c.source, mode: "New" }];
      case "Duplicate": return choices[c.source] === "replace" ? [{ source: c.source, mode: "Replace" }] : [];
      case "DuplicateInBatch":
      case "Unsupported": return [];
      default: {
        const _exhaustive: never = c;
        return _exhaustive;
      }
    }
  });
}

export function importButton(candidates: readonly Candidate[], choices: Choices): { count: number; enabled: boolean } {
  const count = jobsFor(candidates, choices).length;
  return { count, enabled: count > 0 };
}

export function sourceLabel(paths: readonly string[]): string {
  if (paths.length === 0) return "";
  if (paths.length === 1) return paths[0];
  const sep = paths[0].includes("\\") && !paths[0].includes("/") ? "\\" : "/";
  const parts = paths.map((p) => p.split(sep).slice(0, -1));
  const common: string[] = [];
  for (let i = 0; parts.every((p) => i < p.length && p[i] === parts[0][i]); i++) common.push(parts[0][i]);
  return common.join(sep) || sep;
}

export interface Tally { finished: number; ok: number; failed: number }

export function tallyEvents(events: readonly ImportEvent[]): Tally {
  const ok = events.filter((e) => e.kind === "Done").length;
  const failed = events.filter((e) => e.kind === "Failed").length;
  return { finished: ok + failed, ok, failed };
}

export function outcomeOf(events: readonly ImportEvent[], source: string): ImportEvent | null {
  return [...events].reverse().find((e) => e.source === source) ?? null;
}

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
