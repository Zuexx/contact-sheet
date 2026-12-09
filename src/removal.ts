import type { RemoveFailure } from "./ipc/bindings";

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function isRemoveFailure(v: unknown): v is RemoveFailure {
  if (!isRecord(v)) return false;
  if (v.kind === "Blocked") return Array.isArray(v.posts) && v.posts.every((p) => typeof p === "string");
  return v.kind === "Failed" && typeof v.message === "string";
}

export function removalError(thrown: unknown): RemoveFailure {
  if (isRemoveFailure(thrown)) return thrown;
  return { kind: "Failed", message: thrown instanceof Error ? thrown.message : String(thrown) };
}

export function nextAfterRemoval(order: readonly string[], removed: string): string | null {
  const at = order.indexOf(removed);
  if (at === -1) return order[0] ?? null;
  return order[at + 1] ?? order[at - 1] ?? null;
}
