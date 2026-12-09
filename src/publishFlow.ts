import type { Change, Progress, PublishState } from "./ipc/bindings";

export type Phase = "idle" | "committing" | "pushing" | "pushFailed" | "waitingCi" | "ciFailed" | "merged" | "live";

export type Event =
  | { kind: "start" }
  | { kind: "committed" }
  | { kind: "commitFailed" }
  | { kind: "pushed" }
  | { kind: "pushFailed" }
  | { kind: "retry" }
  | { kind: "open"; state: PublishState }
  | { kind: "progress"; progress: Progress };

const BUSY: readonly Phase[] = ["committing", "pushing"];
const WATCHING: readonly Phase[] = ["waitingCi", "ciFailed", "merged"];

export function polls(phase: Phase): boolean {
  return WATCHING.includes(phase);
}

function onProgress(phase: Phase, { remote, checks }: Progress): Phase {
  if (!polls(phase)) return phase;
  if (remote.kind === "NotPushed") return "idle";
  if (remote.kind === "Merged") return phase === "merged" && checks.kind === "Passed" ? "live" : "merged";
  if (phase === "waitingCi" && remote.kind === "Pushed" && checks.kind === "Failed") return "ciFailed";
  return phase;
}

function onOpen(phase: Phase, state: PublishState): Phase {
  if (BUSY.includes(phase) || polls(phase)) return phase;
  if (state.blocked.length === 0 && state.unpushed.length > 0) return "pushFailed";
  if (state.remote.kind === "Pushed") return "waitingCi";
  return phase;
}

export function transition(phase: Phase, event: Event): Phase {
  switch (event.kind) {
    case "start": return BUSY.includes(phase) ? phase : "committing";
    case "committed": return phase === "committing" ? "pushing" : phase;
    case "commitFailed": return phase === "committing" ? "idle" : phase;
    case "pushed": return phase === "pushing" ? "waitingCi" : phase;
    case "pushFailed": return phase === "pushing" ? "pushFailed" : phase;
    case "retry": return phase === "pushFailed" ? "pushing" : phase;
    case "open": return onOpen(phase, event.state);
    case "progress": return onProgress(phase, event.progress);
    default: {
      const _exhaustive: never = event;
      return _exhaustive;
    }
  }
}

export interface FileLine { mark: "+" | "~" | "-"; path: string; files: number }

const IMAGE_DIR = /^(site\/public\/photos\/[^/]+\/)/;
const MARK: Record<Change["kind"], FileLine["mark"]> = { Added: "+", Modified: "~", Deleted: "-" };

export function fileLines(changes: readonly Change[]): FileLine[] {
  const lines = new Map<string, FileLine>();
  for (const c of changes) {
    const dir = IMAGE_DIR.exec(c.path)?.[1];
    const key = dir ?? c.path;
    const found = lines.get(key);
    if (found === undefined) lines.set(key, { mark: MARK[c.kind], path: key, files: 1 });
    else lines.set(key, { ...found, files: found.files + 1, mark: found.mark === MARK[c.kind] ? found.mark : "~" });
  }
  return [...lines.values()].sort((a, b) => a.path.localeCompare(b.path));
}
