import type { PostFile } from "./ipc/bindings";

export const POST_SAVE_DELAY_MS = 500;

export type Status = "clean" | "dirty" | "saving" | "conflict" | "unreadable" | "gone";

export interface Theirs { text: string; version: string }

export interface Editor {
  name: string | null;
  slug: string;
  text: string;
  base: string | null;
  published: boolean;
  encoding: string | null;
  status: Status;
  inFlight: string | null;
  held: boolean;
  error: string | null;
  theirs: Theirs | null;
}

export type SaveEvent =
  | { type: "edit"; text: string }
  | { type: "start" }
  | { type: "saved"; name: string; version: string }
  | { type: "conflict"; text: string; version: string }
  | { type: "failed"; message: string }
  | { type: "unreadable" }
  | { type: "gone" }
  | { type: "taken"; slug: string }
  | { type: "useFile" }
  | { type: "useMine" }
  | { type: "recreate" }
  | { type: "loaded"; file: PostFile }
  | { type: "renamed"; name: string };

export type Request =
  | { kind: "create"; slug: string; text: string }
  | { kind: "save"; name: string; text: string; base: string };

const blank = { status: "clean", inFlight: null, held: false, error: null, theirs: null } as const;

export function opened(file: PostFile): Editor {
  return { ...blank, name: file.name, slug: file.name, text: file.text, base: file.version, published: file.published, encoding: file.encoding ?? null };
}

export function fresh(slug: string, text: string): Editor {
  return { ...blank, name: null, slug, text, base: null, published: false, encoding: null };
}

export const canReload = (s: Editor): boolean => s.status === "clean";

const STOPPED: ReadonlySet<Status> = new Set(["conflict", "unreadable", "gone"]);

function edit(s: Editor, text: string): Editor {
  if (text === s.text) return s;
  if (STOPPED.has(s.status) || s.status === "saving") return { ...s, text };
  return { ...s, text, status: "dirty", held: false };
}

function saving(s: Editor, base: string | null): Editor {
  return { ...s, status: "saving", inFlight: s.text, base, theirs: null };
}

function loaded(s: Editor, file: PostFile): Editor {
  if (s.status === "clean") {
    if (file.version === s.base && file.published === s.published) return s;
    return { ...s, text: file.text, base: file.version, published: file.published, encoding: file.encoding ?? null };
  }
  if (s.status === "unreadable" || s.status === "gone") {
    return { ...s, status: "conflict", published: file.published, theirs: { text: file.text, version: file.version } };
  }
  return s;
}

const settles = (s: Editor) => s.status === "saving" || s.status === "clean";

export function reduce(s: Editor, e: SaveEvent): Editor {
  switch (e.type) {
    case "edit":
      return edit(s, e.text);
    case "start":
      return s.status === "dirty" ? saving(s, s.base) : s;
    case "saved": {
      if (s.status !== "saving") return s;
      const again = s.text !== s.inFlight;
      return { ...s, name: e.name, slug: e.name, base: e.version, encoding: null, status: again ? "dirty" : "clean", inFlight: null, held: false, error: null };
    }
    case "conflict":
      return settles(s) ? { ...s, status: "conflict", inFlight: null, theirs: { text: e.text, version: e.version } } : s;
    case "failed":
      return s.status === "saving" ? { ...s, status: "dirty", inFlight: null, held: true, error: e.message } : s;
    case "unreadable":
      return settles(s) ? { ...s, status: "unreadable", inFlight: null } : s;
    case "gone":
      return settles(s) ? { ...s, status: "gone", inFlight: null } : s;
    case "taken":
      return s.status === "saving" ? { ...s, slug: e.slug, status: "dirty", inFlight: null, held: false } : s;
    case "useFile":
      return s.status === "conflict" && s.theirs !== null
        ? { ...s, status: "clean", text: s.theirs.text, base: s.theirs.version, theirs: null, error: null }
        : s;
    case "useMine":
      return s.status === "conflict" && s.theirs !== null ? saving(s, s.theirs.version) : s;
    case "recreate":
      return s.status === "gone" ? saving({ ...s, slug: s.name ?? s.slug, name: null }, null) : s;
    case "loaded":
      return loaded(s, e.file);
    case "renamed":
      return s.name === null ? { ...s, slug: e.name } : { ...s, name: e.name, slug: e.name };
  }
}

export function request(s: Editor): Request | null {
  if (s.status !== "saving" || s.inFlight === null) return null;
  if (s.name === null) return { kind: "create", slug: s.slug, text: s.inFlight };
  if (s.base === null) return null;
  return { kind: "save", name: s.name, text: s.inFlight, base: s.base };
}
