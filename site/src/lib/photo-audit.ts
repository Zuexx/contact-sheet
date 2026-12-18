export interface PhotoFiles {
  records: Record<string, string>;
  images: Record<string, Record<string, Uint8Array>>;
}

const FIELDS = [
  "id", "file", "taken", "width", "height", "sizes", "placeholder", "color", "make", "model", "lens",
  "focal", "focal35", "aperture", "shutter", "iso", "ev", "title", "caption",
] as const;

const OPTIONAL_FIELDS = ["render", "focus"] as const;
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

function auditRecord(name: string, text: string, images: PhotoFiles["images"]): string[] {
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

export function auditPhotos({ records, images }: PhotoFiles): string[] {
  return [
    ...Object.entries(records).flatMap(([name, text]) => auditRecord(name, text, images)),
    ...Object.entries(images).flatMap(([id, files]) => auditFolder(id, files, records[`${id}.json`])),
  ];
}
