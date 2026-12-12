export interface Selection {
  start: number;
  end: number;
}

export interface Edited {
  text: string;
  selection: Selection;
}

export type InlineMark = "bold" | "italic" | "strike" | "code";
export type LineMark = "h2" | "h3" | "ul" | "ol" | "quote";
export const INKS = ["accent", "amber", "green", "dim"] as const;
export type Ink = (typeof INKS)[number];

interface Splice {
  at: number;
  remove: number;
  insert: string;
}

interface Found {
  openLen: number;
  closeLen: number;
  same: boolean;
}

interface Marker {
  open: string;
  close: string;
  around(text: string, a: number, b: number): Found | null;
  within(text: string, a: number, b: number): { left: number; right: number } | null;
}

interface Span {
  a: number;
  b: number;
}

function runBefore(text: string, at: number, c: string): number {
  let n = 0;
  while (at - n - 1 >= 0 && text[at - n - 1] === c) n++;
  return n;
}

function runAfter(text: string, at: number, c: string, limit = text.length): number {
  let n = 0;
  while (at + n < limit && text[at + n] === c) n++;
  return n;
}

function charMarker(c: string, n: number): Marker {
  const marker = c.repeat(n);
  const covers = (run: number) => (c === "*" && n === 1 ? run % 2 === 1 : run >= n);
  return {
    open: marker,
    close: marker,
    around(text, a, b) {
      return covers(runBefore(text, a, c)) && covers(runAfter(text, b, c)) ? { openLen: n, closeLen: n, same: true } : null;
    },
    within(text, a, b) {
      const left = runAfter(text, a, c, b);
      const right = runBefore(text.slice(0, b), b, c);
      return left > 0 && right > 0 && left + right < b - a ? { left, right } : null;
    },
  };
}

const INLINE: Record<InlineMark, Marker> = {
  bold: charMarker("*", 2),
  italic: charMarker("*", 1),
  strike: charMarker("~", 2),
  code: charMarker("`", 1),
};

const INK_OPEN_END = /<span class="ink-([a-z]+)">$/;
const INK_WHOLE = /^<span class="ink-[a-z]+">([\s\S]*)<\/span>$/;
const SPAN_CLOSE = "</span>";

function inkMarker(color: Ink): Marker {
  return {
    open: `<span class="ink-${color}">`,
    close: SPAN_CLOSE,
    around(text, a, b) {
      const m = INK_OPEN_END.exec(text.slice(0, a));
      if (!m || !text.startsWith(SPAN_CLOSE, b)) return null;
      return { openLen: m[0].length, closeLen: SPAN_CLOSE.length, same: m[1] === color };
    },
    within(text, a, b) {
      const seg = text.slice(a, b);
      const m = INK_WHOLE.exec(seg);
      if (!m || m[1].includes("<span") || m[1].includes(SPAN_CLOSE)) return null;
      return { left: seg.length - m[1].length - SPAN_CLOSE.length, right: SPAN_CLOSE.length };
    },
  };
}

function mapPos(pos: number, edits: readonly Splice[], insertsBefore: boolean): number {
  let shift = 0;
  for (const e of edits) {
    const end = e.at + e.remove;
    if (end > pos) continue;
    if (e.remove === 0 && e.at === pos && !insertsBefore) continue;
    shift += e.insert.length - e.remove;
  }
  return pos + shift;
}

function apply(text: string, edits: readonly Splice[]): string {
  const sorted = [...edits].sort((x, y) => x.at - y.at);
  let out = "";
  let from = 0;
  for (const e of sorted) {
    out += text.slice(from, e.at) + e.insert;
    from = e.at + e.remove;
  }
  return out + text.slice(from);
}

function trimmed(text: string, a: number, b: number): Span | null {
  while (a < b && /\s/.test(text[a])) a++;
  while (b > a && /\s/.test(text[b - 1])) b--;
  return a < b ? { a, b } : null;
}

function segments(text: string, sel: Selection): Span[] {
  const out: Span[] = [];
  let from = sel.start;
  while (from <= sel.end) {
    const nl = text.indexOf("\n", from);
    const to = nl < 0 || nl > sel.end ? sel.end : nl;
    const span = trimmed(text, from, to);
    if (span) out.push(span);
    from = to + 1;
  }
  return out;
}

function located(text: string, span: Span, marker: Marker): { span: Span; found: Found | null } {
  const inner = marker.within(text, span.a, span.b);
  if (inner) {
    const shrunk = { a: span.a + inner.left, b: span.b - inner.right };
    const found = marker.around(text, shrunk.a, shrunk.b);
    if (found) return { span: shrunk, found };
  }
  return { span, found: marker.around(text, span.a, span.b) };
}

function wrapEdits({ a, b }: Span, marker: Marker): Splice[] {
  return [{ at: a, remove: 0, insert: marker.open }, { at: b, remove: 0, insert: marker.close }];
}

function unwrapEdits({ a, b }: Span, found: Found): Splice[] {
  return [{ at: a - found.openLen, remove: found.openLen, insert: "" }, { at: b, remove: found.closeLen, insert: "" }];
}

function recolorEdits({ a }: Span, found: Found, marker: Marker): Splice[] {
  return [{ at: a - found.openLen, remove: found.openLen, insert: marker.open }];
}

function toggle(text: string, sel: Selection, marker: Marker, placeholder: string): Edited {
  const spans = segments(text, sel);
  if (spans.length === 0) {
    const at = sel.start;
    const start = at + marker.open.length;
    return { text: text.slice(0, at) + marker.open + placeholder + marker.close + text.slice(sel.end), selection: { start, end: start + placeholder.length } };
  }
  if (spans.length === 1) {
    const { span, found } = located(text, spans[0], marker);
    const edits = found === null ? wrapEdits(span, marker) : found.same ? unwrapEdits(span, found) : recolorEdits(span, found, marker);
    return { text: apply(text, edits), selection: { start: mapPos(span.a, edits, true), end: mapPos(span.b, edits, false) } };
  }
  const parts = spans.map((s) => located(text, s, marker));
  const allSame = parts.every((p) => p.found?.same === true);
  const edits = parts.flatMap(({ span, found }) => {
    if (allSame && found) return unwrapEdits(span, found);
    if (found === null) return wrapEdits(span, marker);
    return found.same ? [] : recolorEdits(span, found, marker);
  });
  return { text: apply(text, edits), selection: { start: mapPos(sel.start, edits, false), end: mapPos(sel.end, edits, true) } };
}

export function wrap(text: string, sel: Selection, mark: InlineMark, placeholder: string): Edited {
  return toggle(text, sel, INLINE[mark], placeholder);
}

export function ink(text: string, sel: Selection, color: Ink, placeholder: string): Edited {
  return toggle(text, sel, inkMarker(color), placeholder);
}

const HEADING = /^#{1,6} /;
const LIST = /^(?:[-*+]|\d+[.)]) /;
const QUOTE = /^> ?/;

const HAS: Record<LineMark, RegExp> = { h2: /^## /, h3: /^### /, ul: /^[-*+] /, ol: /^\d+[.)] /, quote: QUOTE };
const FAMILY: Record<LineMark, RegExp> = { h2: HEADING, h3: HEADING, ul: LIST, ol: LIST, quote: QUOTE };

function prefixOf(mark: LineMark, n: number): string {
  switch (mark) {
    case "h2": return "## ";
    case "h3": return "### ";
    case "ul": return "- ";
    case "ol": return `${n}. `;
    case "quote": return "> ";
  }
}

export function toggleLines(text: string, sel: Selection, mark: LineMark): Edited {
  const from = text.lastIndexOf("\n", sel.start - 1) + 1;
  const last = sel.end > sel.start && text[sel.end - 1] === "\n" ? sel.end - 1 : sel.end;
  const nl = text.indexOf("\n", last);
  const to = nl < 0 ? text.length : nl;
  const lines = text.slice(from, to).split("\n");
  const blank = (line: string) => line.trim() === "";
  const targets = lines.every(blank) ? lines.map((_, i) => i === 0) : lines.map((l) => !blank(l));
  const remove = lines.every((l, i) => !targets[i] || HAS[mark].test(l));
  let n = 0;
  const changes = lines.map((line, i) => {
    if (!targets[i]) return { line, cut: 0, add: 0 };
    const family = FAMILY[mark].exec(line)?.[0].length ?? 0;
    if (remove) return { line: line.slice(family), cut: family, add: 0 };
    if (mark === "quote") return { line: `> ${line}`, cut: 0, add: 2 };
    const prefix = prefixOf(mark, ++n);
    return { line: prefix + line.slice(family), cut: family, add: prefix.length };
  });
  const block = changes.map((c) => c.line).join("\n");
  const out = text.slice(0, from) + block + text.slice(to);
  if (sel.start === sel.end) {
    const before = text.slice(from, sel.start).split("\n").length - 1;
    const lineStart = from + lines.slice(0, before).reduce((sum, l) => sum + l.length + 1, 0);
    const newLineStart = from + changes.slice(0, before).reduce((sum, c) => sum + c.line.length + 1, 0);
    const { cut, add } = changes[before];
    const caret = newLineStart + Math.max(sel.start - lineStart - cut, 0) + add;
    return { text: out, selection: { start: caret, end: caret } };
  }
  return { text: out, selection: { start: from, end: from + block.length + Math.max(sel.end - to, 0) } };
}

export function insertRule(text: string, sel: Selection): Edited {
  const nl = text.indexOf("\n", sel.end);
  const before = text.slice(0, nl < 0 ? text.length : nl).replace(/\n+$/, "");
  const after = nl < 0 ? "" : text.slice(nl + 1).replace(/^\n+/, "");
  const head = `${before}${before === "" ? "" : "\n\n"}---\n\n`;
  return { text: head + after, selection: { start: head.length, end: head.length } };
}

const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
const SAFE_SCHEMES = new Set(["http", "https", "mailto", "tel"]);
const BARE_DOMAIN = /^[^\s/:]+\.[a-z]{2,}(?:[/?#]\S*)?$/i;

export function linkTarget(url: string): string | null {
  const href = url.trim();
  if (href === "") return null;
  if (href.startsWith("/") || href.startsWith("#")) return href;
  const scheme = SCHEME.exec(href)?.[1].toLowerCase();
  if (scheme !== undefined) return SAFE_SCHEMES.has(scheme) ? href : null;
  return BARE_DOMAIN.test(href) ? `https://${href}` : null;
}

export function link(text: string, sel: Selection, url: string, placeholder: string): Edited {
  const href = url.trim();
  const dest = /[\s()<>]/.test(href) ? `<${href}>` : href;
  const label = text.slice(sel.start, sel.end);
  if (label === "") {
    const start = sel.start + 1;
    return { text: `${text.slice(0, sel.start)}[${placeholder}](${dest})${text.slice(sel.end)}`, selection: { start, end: start + placeholder.length } };
  }
  const made = `[${label}](${dest})`;
  const caret = sel.start + made.length;
  return { text: text.slice(0, sel.start) + made + text.slice(sel.end), selection: { start: caret, end: caret } };
}
