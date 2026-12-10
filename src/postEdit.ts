import type { PostError, PostFile } from "./ipc/bindings";
import { parsePost, writePost, writeRaw, type Fields, type RawPost } from "./postFile";

const LEAD = /^\r?\n/;

function rawOf(text: string): RawPost {
  const parsed = parsePost(text);
  return parsed.ok ? parsed.post : parsed.raw;
}

const leadOf = (raw: RawPost): string => (raw.rawFront === null ? "" : LEAD.exec(raw.body)?.[0] ?? "");

export function bodyOf(text: string): string {
  const raw = rawOf(text);
  return raw.body.slice(leadOf(raw).length);
}

const BREAK = /\r?\n/g;

function onlyCrlf(raw: RawPost): boolean {
  const inBody = raw.body.match(BREAK) ?? [];
  const sample = inBody.length > 0 ? inBody : raw.rawFront?.match(BREAK) ?? [];
  return sample.length > 0 && sample.every((b) => b === "\r\n");
}

export function withBody(text: string, body: string): string {
  const raw = rawOf(text);
  const { head, rawFront } = raw;
  const written = onlyCrlf(raw) ? body.replace(BREAK, "\r\n") : body;
  return writeRaw({ head, rawFront, body: leadOf(raw) + written });
}

export function withFields(text: string, fields: Fields): string | null {
  const parsed = parsePost(text);
  return parsed.ok ? writePost(parsed.post, fields) : null;
}

export interface Entry {
  name: string;
  title: string;
  date: string;
  draft: boolean;
  broken: boolean;
  time: number;
}

export function entryOf(file: PostFile): Entry {
  const parsed = parsePost(file.text);
  if (!parsed.ok) return { name: file.name, title: "", date: "", draft: false, broken: true, time: Number.NaN };
  const { title, date, draft } = parsed.post.fields;
  return { name: file.name, title, date, draft, broken: false, time: date === "" ? Number.NaN : new Date(date).getTime() };
}

export function newestPosts(files: readonly PostFile[]): PostFile[] {
  const keyed = files.map((f) => ({ f, t: entryOf(f).time }));
  keyed.sort((a, b) => {
    const at = Number.isNaN(a.t), bt = Number.isNaN(b.t);
    if (at !== bt) return at ? 1 : -1;
    if (!at && a.t !== b.t) return b.t - a.t;
    return a.f.name.localeCompare(b.f.name);
  });
  return keyed.map((k) => k.f);
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function isPostError(v: unknown): v is PostError {
  if (!isRecord(v)) return false;
  switch (v.kind) {
    case "Conflict":
      return typeof v.text === "string" && typeof v.version === "string";
    case "Failed":
      return typeof v.message === "string";
    case "Unreadable":
    case "Exists":
    case "Locked":
    case "Invalid":
    case "NotFound":
      return true;
    default:
      return false;
  }
}

export function postError(thrown: unknown): PostError {
  if (isPostError(thrown)) return thrown;
  return { kind: "Failed", message: thrown instanceof Error ? thrown.message : String(thrown) };
}
