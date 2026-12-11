import { Document, YAMLMap, isMap, isNode, isScalar, isSeq, parseDocument, visit, type DocumentOptions, type Pair, type ParseOptions, type Scalar, type SchemaOptions } from "yaml";
import { stampDate } from "./postDate";

const ASTRO_YAML: DocumentOptions & SchemaOptions & ParseOptions = { customTags: ["timestamp"], merge: true, schema: "core" };
const FRONTMATTER = /(?:^﻿?|^\s*\n)(---|\+\+\+)([\s\S]*?\n)(?:---|\+\+\+)/;

export interface Fields {
  title: string;
  date: string;
  description: string;
  cover: string;
  photos: string[];
  font: PostFont;
  draft: boolean;
}

export const POST_FONTS = ["serif", "kai", "iansui"] as const;
export type PostFont = "" | (typeof POST_FONTS)[number];
const isPostFont = (s: string): s is PostFont => (POST_FONTS as readonly string[]).includes(s);

const FIELD_ORDER = ["title", "date", "description", "cover", "photos", "font", "draft"] as const satisfies readonly (keyof Fields)[];
type FieldName = (typeof FIELD_ORDER)[number];
const isFieldName = (key: string): key is FieldName => (FIELD_ORDER as readonly string[]).includes(key);

export interface RawPost {
  head: string;
  rawFront: string | null;
  body: string;
}

export interface Parsed extends RawPost {
  fields: Fields;
  extra: Pair[];
  dateNode: Scalar | null;
}

export type FrontError = { kind: "yaml"; message: string } | { kind: "toml" } | { kind: "notMap" } | { kind: "field"; field: FieldName };

export type ParseResult = { ok: true; post: Parsed } | { ok: false; error: FrontError; raw: RawPost };

export const emptyFields = (): Fields => ({ title: "", date: "", description: "", cover: "", photos: [], font: "", draft: false });

function split(text: string): { raw: RawPost; fence: string | null } {
  const m = FRONTMATTER.exec(text);
  if (!m) return { raw: { head: "", rawFront: null, body: text }, fence: null };
  const fenceAt = m.index + m[0].indexOf(m[1]);
  return { raw: { head: text.slice(0, fenceAt), rawFront: m[2], body: text.slice(m.index + m[0].length) }, fence: m[1] };
}

const scalarString = (node: unknown): string | null => (isScalar(node) && typeof node.value === "string" ? node.value : null);

function readField(field: FieldName, node: unknown, fields: Fields): boolean {
  switch (field) {
    case "title":
    case "description":
    case "cover": {
      const value = scalarString(node);
      if (value === null) return false;
      fields[field] = value;
      return true;
    }
    case "date": {
      if (!isScalar(node)) return false;
      if (node.value instanceof Date) {
        fields.date = node.source ?? stampDate(node.value);
        return true;
      }
      if (typeof node.value !== "string") return false;
      fields.date = node.value;
      return true;
    }
    case "photos": {
      if (!isSeq(node)) return false;
      const ids = node.items.map(scalarString);
      if (ids.some((id) => id === null)) return false;
      fields.photos = ids.filter((id): id is string => id !== null);
      return true;
    }
    case "font": {
      const value = scalarString(node);
      if (value === null || !isPostFont(value)) return false;
      fields.font = value;
      return true;
    }
    case "draft": {
      if (!isScalar(node) || typeof node.value !== "boolean") return false;
      fields.draft = node.value;
      return true;
    }
  }
}

export function parsePost(text: string): ParseResult {
  const { raw, fence } = split(text);
  const fail = (error: FrontError): ParseResult => ({ ok: false, error, raw });
  const fields = emptyFields();
  if (raw.rawFront === null) return { ok: true, post: { ...raw, fields, extra: [], dateNode: null } };
  if (fence === "+++") return fail({ kind: "toml" });
  const doc = parseDocument(raw.rawFront, ASTRO_YAML);
  if (doc.errors.length > 0) return fail({ kind: "yaml", message: doc.errors[0].message });
  if (doc.contents === null) return { ok: true, post: { ...raw, fields, extra: [], dateNode: null } };
  if (!isMap(doc.contents)) return fail({ kind: "notMap" });
  const extra: Pair[] = [];
  let dateNode: Scalar | null = null;
  for (const pair of doc.contents.items) {
    const key = isScalar(pair.key) ? String(pair.key.value) : null;
    if (key === null || !isFieldName(key)) {
      extra.push(pair);
      continue;
    }
    if (!readField(key, pair.value, fields)) return fail({ kind: "field", field: key });
    if (key === "date" && isScalar(pair.value)) dateNode = pair.value;
  }
  return { ok: true, post: { ...raw, fields, extra, dateNode } };
}

export type FrontData = { ok: true; data: Record<string, unknown>; dateSource: string | null; body: string } | { ok: false; error: FrontError };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

export function frontData(text: string): FrontData {
  const { raw, fence } = split(text);
  if (raw.rawFront === null) return { ok: true, data: {}, dateSource: null, body: raw.body };
  if (fence === "+++") return { ok: false, error: { kind: "toml" } };
  const doc = parseDocument(raw.rawFront, ASTRO_YAML);
  if (doc.errors.length > 0) return { ok: false, error: { kind: "yaml", message: doc.errors[0].message } };
  const js: unknown = doc.contents === null ? undefined : doc.toJS();
  const data = isObject(js) ? js : {};
  const dateNode = isMap(doc.contents) ? doc.contents.get("date", true) : undefined;
  const dateSource = isScalar(dateNode) && dateNode.value instanceof Date ? dateNode.source ?? null : null;
  return { ok: true, data, dateSource, body: raw.body };
}

export function writeRaw(post: RawPost): string {
  if (post.rawFront === null) return post.head + post.body;
  return `${post.head}---${post.rawFront}---${post.body}`;
}

function dropComments(doc: Document): void {
  visit(doc, (_key, n) => {
    if (isNode(n)) {
      n.comment = null;
      n.commentBefore = null;
    }
  });
}

function lineEnding(post: RawPost): string {
  const sample = post.rawFront ?? post.body;
  return sample.includes("\r\n") ? "\r\n" : "\n";
}

export function writePost(post: Parsed, fields: Fields): string {
  const doc = new Document(undefined, ASTRO_YAML);
  const map = new YAMLMap<unknown, unknown>(doc.schema);
  map.add(doc.createPair("title", fields.title));
  if (fields.date !== "") {
    const keepOriginal = post.dateNode !== null && post.dateNode.source === fields.date;
    map.add(doc.createPair("date", keepOriginal && post.dateNode ? post.dateNode.clone() : fields.date));
  }
  if (fields.description !== "") map.add(doc.createPair("description", fields.description));
  if (fields.cover !== "") map.add(doc.createPair("cover", fields.cover));
  if (fields.photos.length > 0) map.add(doc.createPair("photos", fields.photos));
  if (fields.font !== "") map.add(doc.createPair("font", fields.font));
  map.add(doc.createPair("draft", fields.draft));
  for (const pair of post.extra) map.add(pair.clone());
  doc.contents = map;
  dropComments(doc);
  const eol = lineEnding(post);
  const yaml = doc.toString({ lineWidth: 0 }).replace(/\n/g, eol);
  const closing = post.rawFront === null ? eol : "";
  return `${post.head}---${eol}${yaml}---${closing}${post.body}`;
}

export function newPost(now: Date): Parsed {
  return { head: "", rawFront: "\n", body: "\n", fields: { ...emptyFields(), date: stampDate(now), draft: true }, extra: [], dateNode: null };
}
