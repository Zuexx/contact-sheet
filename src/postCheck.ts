import { slug as githubSlug } from "github-slugger";
import type { Definition, Nodes } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import type { Change, PostFile } from "./ipc/bindings";
import { stampDate } from "./postDate";
import { frontData, parsePost, POST_FONTS, writePost, type FrontError } from "./postFile";
import { INKS } from "./postToolbar";
import { tr } from "./i18n";

export type SchemaField = "title" | "date" | "description" | "cover" | "photos" | "font" | "draft";

export type Problem =
  | { kind: "unreadable"; post: string; error: FrontError }
  | { kind: "cannotRead"; post: string }
  | { kind: "noTitle"; post: string }
  | { kind: "badDate"; post: string; date: string }
  | { kind: "oddDate"; post: string; date: string }
  | { kind: "badField"; post: string; field: SchemaField }
  | { kind: "badFont"; post: string; font: string }
  | { kind: "missingPhoto"; post: string; id: string }
  | { kind: "localImage"; post: string; src: string }
  | { kind: "badInk"; post: string; ink: string }
  | { kind: "badName"; post: string }
  | { kind: "badSlug"; post: string; slug: string };

export const warnsOnly = (p: Problem) => p.kind === "oddDate" || p.kind === "badInk";

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:([T ])(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?( ?)(?:Z|[+-]\d{2}:\d{2})?)?$/;

function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function wellFormed(source: string, fromYamlTimestamp: boolean): boolean {
  const m = ISO_DATE.exec(source);
  if (m === null) return false;
  const [year, month, day] = [m[1], m[2], m[3]].map(Number);
  if (month < 1 || month > 12 || day < 1 || day > daysIn(year, month)) return false;
  if ((m[4] === " " || m[8] === " ") && !fromYamlTimestamp) return false;
  if (m[5] !== undefined && (Number(m[5]) > 23 || Number(m[6]) > 59 || Number(m[7] ?? 0) > 59)) return false;
  return true;
}

const SLASH_DATE = /^(\d{4})\/(\d{1,2})\/(\d{1,2})(?: (\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;
const SPACED_DATE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?(?: [+-]\d{4})?$/;

function readableEverywhere(source: string): boolean {
  const m = SLASH_DATE.exec(source) ?? SPACED_DATE.exec(source);
  if (m === null) return false;
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map((x) => Number(x ?? 0));
  return month >= 1 && month <= 12 && day >= 1 && day <= daysIn(year, month) && hour <= 23 && minute <= 59 && second <= 59;
}

const pad = (n: number | string) => String(n).padStart(2, "0");

function standardDate(value: unknown): string | null {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : stampDate(value);
  if (typeof value !== "string") return null;
  const m = SLASH_DATE.exec(value) ?? SPACED_DATE.exec(value);
  if (m !== null) {
    if (!readableEverywhere(value)) return null;
    const [year, month, day, hour, minute, second] = m.slice(1, 7).map((x) => Number(x ?? 0));
    const zone = /([+-])(\d{2})(\d{2})$/.exec(value);
    const seconds = second === 0 ? "" : `:${pad(second)}`;
    if (zone === null) return stampDate(new Date(year, month - 1, day, hour, minute)).replace(/(T\d{2}:\d{2})/, `$1${seconds}`);
    return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}${seconds}${zone[1]}${zone[2]}:${zone[3]}`;
  }
  if (/^\d{4}-\d{1,2}-\d{1,2}/.test(value)) return null;
  const at = new Date(value);
  return Number.isNaN(at.getTime()) ? null : stampDate(at);
}

export function dateFix(file: PostFile): { date: string; text: string } | null {
  const front = frontData(file.text);
  if (!front.ok || dateProblem(file.name, front.data.date, front.dateSource) === null) return null;
  const date = standardDate(front.data.date);
  const parsed = parsePost(file.text);
  if (date === null || !parsed.ok) return null;
  return { date, text: writePost(parsed.post, { ...parsed.post.fields, date }) };
}

function dateProblem(post: string, value: unknown, source: string | null): Problem | null {
  if (value instanceof Date) {
    const date = source ?? value.toISOString();
    if (Number.isNaN(value.getTime())) return { kind: "badDate", post, date };
    return wellFormed(date, true) ? null : { kind: "oddDate", post, date };
  }
  if (typeof value === "string") {
    if (wellFormed(value, false)) return null;
    return readableEverywhere(value) ? { kind: "oddDate", post, date: value } : { kind: "badDate", post, date: value };
  }
  return { kind: "badDate", post, date: value === undefined || value === null ? "" : String(value) };
}

const PHOTO_REF = /(?:\]\(\s*<?|^[ \t]{0,3}\[[^\]\n]+\]:[ \t]*<?|\bsrc\s*=\s*["']?)photo:([\w-]+)/gm;
const MARKDOWN_IMAGE = /!\[[^\]\n]*\]\(\s*<?([^\s)>]+)/g;
const CLASS_ATTR = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+))/g;
const KEEPS_BUILDING = /^(?:photo:|[a-z][a-z0-9+.-]*:|\/|#)/i;

const unique = <T,>(xs: T[]) => [...new Set(xs)];

const PHOTO_SRC = /^photo:([\w-]+)$/;

function walk(node: Nodes, visit: (n: Nodes) => void) {
  visit(node);
  if ("children" in node) for (const child of node.children) walk(child, visit);
}

function imageUrls(body: string): string[] {
  const tree = fromMarkdown(body, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
  const definitions = new Map<string, Definition>();
  walk(tree, (n) => {
    if (n.type === "definition" && !definitions.has(n.identifier)) definitions.set(n.identifier, n);
  });
  const urls: string[] = [];
  walk(tree, (n) => {
    if (n.type === "image") urls.push(n.url);
    if (n.type === "imageReference") {
      const url = definitions.get(n.identifier)?.url;
      if (url !== undefined) urls.push(url);
    }
  });
  return urls;
}

function bodyProblems(post: string, body: string, ids: string[], photoIds: ReadonlySet<string>): Problem[] {
  const out: Problem[] = [];
  const urls = imageUrls(body);
  const parsedIds = urls.flatMap((url) => PHOTO_SRC.exec(url)?.[1] ?? []);
  const referenced = unique([...ids, ...[...body.matchAll(PHOTO_REF)].map((m) => m[1]), ...parsedIds]);
  for (const id of referenced) if (!photoIds.has(id)) out.push({ kind: "missingPhoto", post, id });
  for (const src of unique([...[...body.matchAll(MARKDOWN_IMAGE)].map((m) => m[1]), ...urls])) {
    if (!KEEPS_BUILDING.test(src)) out.push({ kind: "localImage", post, src });
  }
  const classes = [...body.matchAll(CLASS_ATTR)].flatMap((m) => (m[1] ?? m[2] ?? m[3]).split(/\s+/));
  const known = new Set<string>(INKS.map((ink) => `ink-${ink}`));
  for (const ink of unique(classes.filter((c) => c.startsWith("ink-")))) {
    if (!known.has(ink)) out.push({ kind: "badInk", post, ink });
  }
  return out;
}

const isStringOrMissing = (v: unknown) => v === undefined || typeof v === "string";

const slugifiesEmpty = (name: string) => name.split("/").map((segment) => githubSlug(segment)).join("/").replace(/\/index$/, "") === "";
const DOT_SEGMENT = /(?:^|\/)\.{1,2}(?:\/|$)/;

function postProblems(file: PostFile, photoIds: ReadonlySet<string>): Problem[] {
  const post = file.name;
  const front = frontData(file.text);
  if (!front.ok) return [{ kind: "unreadable", post, error: front.error }];
  const { data, dateSource, body } = front;
  const out: Problem[] = [];

  if (data.slug !== undefined && data.slug !== null && data.slug !== "") {
    if (DOT_SEGMENT.test(String(data.slug))) out.push({ kind: "badSlug", post, slug: String(data.slug) });
  } else if (slugifiesEmpty(post)) out.push({ kind: "badName", post });

  if (data.title === undefined || (typeof data.title === "string" && data.title.trim() === "")) out.push({ kind: "noTitle", post });
  else if (typeof data.title !== "string") out.push({ kind: "badField", post, field: "title" });

  const date = dateProblem(post, data.date, dateSource);
  if (date !== null) out.push(date);

  for (const field of ["description", "cover"] as const) {
    if (!isStringOrMissing(data[field])) out.push({ kind: "badField", post, field });
  }
  const photos = data.photos;
  const photoList = Array.isArray(photos) && photos.every((p) => typeof p === "string") ? photos : null;
  if (photos !== undefined && photoList === null) out.push({ kind: "badField", post, field: "photos" });

  if (typeof data.font === "string") {
    if (!(POST_FONTS as readonly string[]).includes(data.font)) out.push({ kind: "badFont", post, font: data.font });
  } else if (data.font !== undefined) out.push({ kind: "badField", post, field: "font" });

  if (data.draft !== undefined && typeof data.draft !== "boolean") out.push({ kind: "badField", post, field: "draft" });

  const cover = typeof data.cover === "string" && data.cover !== "" ? [data.cover] : [];
  return [...out, ...bodyProblems(post, body, [...cover, ...(photoList ?? [])], photoIds)];
}

export function problems(posts: readonly PostFile[], unreadable: readonly string[], photoIds: ReadonlySet<string>): Problem[] {
  const sorted = [...posts].sort((a, b) => a.name.localeCompare(b.name));
  return [
    ...sorted.flatMap((file) => postProblems(file, photoIds)),
    ...[...unreadable].sort().map((post): Problem => ({ kind: "cannotRead", post })),
  ];
}

const POSTS_DIR = "site/src/content/posts/";

export function draftsIn<T extends PostFile>(posts: readonly T[], changes: readonly Change[]): T[] {
  const changed = new Set(changes.filter((c) => c.kind !== "Deleted" && c.path.startsWith(POSTS_DIR)).map((c) => c.path.slice(POSTS_DIR.length)));
  return posts.filter((p) => {
    if (!changed.has(`${p.name}.md`)) return false;
    const parsed = parsePost(p.text);
    return parsed.ok && parsed.post.fields.draft;
  });
}

export function frontProblem(error: FrontError): string {
  switch (error.kind) {
    case "yaml": return tr("frontmatter 的 YAML 讀不了：{message}", { message: error.message });
    case "toml": return tr("frontmatter 是 TOML（+++），app 只認得 YAML（---）");
    case "notMap": return tr("frontmatter 不是「欄位: 值」的格式");
    case "field": return tr("欄位 {field} 的格式網站讀不了", { field: error.field });
  }
}

export function problemText(p: Problem): string {
  switch (p.kind) {
    case "unreadable": return frontProblem(p.error);
    case "cannotRead": return tr("app 讀不了這個檔（沒有權限或認不出編碼）");
    case "noTitle": return tr("沒有標題");
    case "badDate": return p.date === "" ? tr("沒有日期") : tr("日期 {date} 網站不一定讀得了，要像 2026-12-10T14:30+08:00", { date: p.date });
    case "oddDate": return tr("日期 {date} 不是 2026-12-10T14:30+08:00 的格式，網站顯示的日子可能不對", { date: p.date });
    case "badField": return tr("欄位 {field} 的格式網站讀不了", { field: p.field });
    case "badFont": return tr("不認得的字型 {font}", { font: p.font });
    case "missingPhoto": return tr("找不到照片 {id}", { id: p.id });
    case "localImage": return tr("圖片 {src} 不是照片，網站建置會失敗；照片請從照片條插入", { src: p.src });
    case "badInk": return tr("不認得的顏色 {ink}，網站上不會變色", { ink: p.ink });
    case "badName": return tr("檔名裡沒有字母或數字，網站做不出網址；請改檔名");
    case "badSlug": return tr("slug: {slug} 裡有 . 或 .. 的路徑，網站做不出網址", { slug: p.slug });
  }
}
