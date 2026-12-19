import { SERIES_SLUG, UNKNOWN } from "./series.ts";

export interface PhotoFiles {
  records: Record<string, string>;
  images: Record<string, Record<string, Uint8Array>>;
  series: string | null;
}

const FIELDS = [
  "id", "file", "taken", "width", "height", "sizes", "placeholder", "color", "make", "model", "lens",
  "focal", "focal35", "aperture", "shutter", "iso", "ev", "title", "caption",
] as const;

const OPTIONAL_FIELDS = ["render", "focus", "series"] as const;
const SERIES_FIELDS: readonly string[] = ["slug", "name", "cover"];
const SERIES_FILE = "series.json";
const FOCUS_FIELDS: readonly string[] = ["x", "y"];
const FOCUS_MAX = 100;
const RENDER_FIELDS = ["tool", "prompt"];
const RENDER_TOOLS = ["ComfyUI"];

const VP8X_ALPHA_FLAG = 0x10;
const DATA_URL_PREFIX = "data:image/webp;base64,";

function ascii(bytes: Uint8Array, at: number): string {
  return String.fromCharCode(...bytes.subarray(at, at + 4));
}

export function webpIsClean(bytes: Uint8Array): boolean {
  if (bytes.length < 12) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (ascii(bytes, 0) !== "RIFF" || ascii(bytes, 8) !== "WEBP" || view.getUint32(4, true) + 8 !== bytes.length) return false;
  let pos = 12;
  let hasImage = false;
  while (pos < bytes.length) {
    if (pos + 8 > bytes.length) return false;
    const tag = ascii(bytes, pos);
    const len = view.getUint32(pos + 4, true);
    const end = pos + 8 + len;
    if (end > bytes.length) return false;
    if (tag === "VP8 " || tag === "VP8L") hasImage = true;
    else if (tag === "VP8X") {
      if (len < 1 || ((bytes[pos + 8] ?? 0) & ~VP8X_ALPHA_FLAG) !== 0) return false;
    } else if (tag !== "ALPH") return false;
    pos = end + (len % 2);
  }
  return hasImage && pos === bytes.length;
}

function placeholderIsClean(placeholder: unknown): boolean {
  if (typeof placeholder !== "string" || !placeholder.startsWith(DATA_URL_PREFIX)) return false;
  return webpIsClean(Uint8Array.from(atob(placeholder.slice(DATA_URL_PREFIX.length)), (c) => c.charCodeAt(0)));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function auditFocus(name: string, focus: unknown): string[] {
  if (!isObject(focus)) return [`${name}: focus is not an object`];
  const problems = Object.keys(focus).filter((key) => !FOCUS_FIELDS.includes(key)).map((key) => `${name}: focus has unknown field ${key}`);
  for (const axis of FOCUS_FIELDS) {
    const value = focus[axis];
    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > FOCUS_MAX) problems.push(`${name}: focus ${axis} is ${String(value)}`);
  }
  return problems;
}

function auditRender(name: string, render: unknown): string[] {
  if (!isObject(render)) return [`${name}: render is not an object`];
  const problems = Object.keys(render).filter((key) => !RENDER_FIELDS.includes(key)).map((key) => `${name}: render has unknown field ${key}`);
  if (!RENDER_TOOLS.includes(String(render.tool))) problems.push(`${name}: render tool is ${String(render.tool)}`);
  if (typeof render.prompt !== "string" || !render.prompt.trim()) problems.push(`${name}: render prompt is empty`);
  return problems;
}

function auditSeriesEntry(entry: unknown, index: number, seen: Set<string>): string[] {
  if (!isObject(entry)) return [`${SERIES_FILE}: entry ${index} is not an object`];
  const slug = String(entry.slug);
  const problems = Object.keys(entry).filter((key) => !SERIES_FIELDS.includes(key)).map((key) => `${SERIES_FILE}: ${slug} has unknown field ${key}`);
  if (typeof entry.slug !== "string" || !SERIES_SLUG.test(entry.slug)) problems.push(`${SERIES_FILE}: slug ${slug} is not a-z0-9-`);
  else if (entry.slug === UNKNOWN) problems.push(`${SERIES_FILE}: slug ${slug} is reserved`);
  else if (seen.has(entry.slug)) problems.push(`${SERIES_FILE}: slug ${slug} is listed twice`);
  seen.add(slug);
  if (typeof entry.name !== "string" || !entry.name.trim()) problems.push(`${SERIES_FILE}: ${slug} has an empty name`);
  if ("cover" in entry && typeof entry.cover !== "string") problems.push(`${SERIES_FILE}: ${slug} cover is not a string`);
  return problems;
}

function auditSeriesList(text: string | null): { slugs: Set<string>; problems: string[] } {
  const slugs = new Set<string>();
  if (text === null) return { slugs, problems: [] };
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { slugs, problems: [`${SERIES_FILE}: not JSON`] };
  }
  if (!Array.isArray(parsed)) return { slugs, problems: [`${SERIES_FILE}: not an array`] };
  return { slugs, problems: parsed.flatMap((entry, index) => auditSeriesEntry(entry, index, slugs)) };
}

function auditSeries(name: string, record: Record<string, unknown>, slugs: ReadonlySet<string>): string[] {
  const series = record.series;
  if (typeof series !== "string") return [`${name}: series is not a string`];
  if (!("render" in record)) return [`${name}: series on a photo that is not a render`];
  return slugs.has(series) ? [] : [`${name}: series ${series} is not in ${SERIES_FILE}`];
}

function auditRecord(name: string, text: string, images: PhotoFiles["images"], slugs: ReadonlySet<string>): string[] {
  const id = name.replace(/\.json$/, "");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return [`${name}: not JSON`];
  }
  if (!isObject(parsed)) return [`${name}: not JSON`];
  const known: readonly string[] = [...FIELDS, ...OPTIONAL_FIELDS];
  const problems = [
    ...Object.keys(parsed).filter((key) => !known.includes(key)).map((key) => `${name}: unknown field ${key}`),
    ...FIELDS.filter((key) => !(key in parsed)).map((key) => `${name}: missing field ${key}`),
  ];
  if ("render" in parsed) problems.push(...auditRender(name, parsed.render));
  if ("focus" in parsed) problems.push(...auditFocus(name, parsed.focus));
  if ("series" in parsed) problems.push(...auditSeries(name, parsed, slugs));
  if (parsed.id !== id) problems.push(`${name}: id is ${String(parsed.id)}`);
  if ("placeholder" in parsed && !placeholderIsClean(parsed.placeholder)) problems.push(`${name}: placeholder is not a clean WebP`);
  const folder = images[id];
  if (folder === undefined) return [...problems, `${name}: no images`];
  const sizes = Array.isArray(parsed.sizes) ? parsed.sizes.map((size) => `${String(size)}.webp`) : [];
  for (const size of sizes) if (!(size in folder)) problems.push(`${id}/${size}: missing`);
  return problems;
}

function auditFolder(id: string, files: Record<string, Uint8Array>, record: string | undefined): string[] {
  if (record === undefined) return [`${id}/: no record`];
  let sizes: string[] = [];
  try {
    const parsed: unknown = JSON.parse(record);
    if (isObject(parsed) && Array.isArray(parsed.sizes)) sizes = parsed.sizes.map((size) => `${String(size)}.webp`);
  } catch {
    return [];
  }
  return Object.entries(files).flatMap(([file, bytes]) => {
    if (!sizes.includes(file)) return [`${id}/${file}: not a published size`];
    return webpIsClean(bytes) ? [] : [`${id}/${file}: not a clean WebP`];
  });
}

export function auditPhotos({ records, images, series }: PhotoFiles): string[] {
  const list = auditSeriesList(series);
  return [
    ...list.problems,
    ...Object.entries(records).flatMap(([name, text]) => auditRecord(name, text, images, list.slugs)),
    ...Object.entries(images).flatMap(([id, files]) => auditFolder(id, files, records[`${id}.json`])),
  ];
}
