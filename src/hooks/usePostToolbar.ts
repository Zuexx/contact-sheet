import { useRef, useState, type KeyboardEvent, type RefObject } from "react";
import { tr } from "../i18n";
import { insertPhoto } from "../postInsert";
import { ink, insertRule, link, linkTarget, toggleLines, wrap, type Edited, type Ink, type InlineMark, type LineMark, type Selection } from "../postToolbar";

export type ToolAction =
  | { kind: "inline"; mark: InlineMark }
  | { kind: "line"; mark: LineMark }
  | { kind: "rule" }
  | { kind: "ink"; color: Ink };

export interface PostToolbarApi {
  area: RefObject<HTMLTextAreaElement | null>;
  linking: boolean;
  run(action: ToolAction): void;
  openLink(): void;
  applyLink(url: string): void;
  cancelLink(): void;
  insertPhoto(id: string): void;
  onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>): void;
}

function inlinePlaceholder(mark: InlineMark): string {
  switch (mark) {
    case "bold": return tr("粗體字");
    case "italic": return tr("斜體字");
    case "strike": return tr("刪除的字");
    case "code": return tr("程式碼");
  }
}

function differing(a: string, b: string): { from: number; to: number; insert: string } {
  let from = 0;
  while (from < a.length && from < b.length && a[from] === b[from]) from++;
  let tail = 0;
  while (tail < a.length - from && tail < b.length - from && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++;
  return { from, to: a.length - tail, insert: b.slice(from, b.length - tail) };
}

function replaceIn(el: HTMLTextAreaElement, next: Edited, onBody: (body: string) => void): void {
  el.focus();
  if (el.value !== next.text) {
    const { from, to, insert } = differing(el.value, next.text);
    el.setSelectionRange(from, to);
    const done = insert === "" ? document.execCommand("delete") : document.execCommand("insertText", false, insert);
    if (!done || el.value !== next.text) {
      el.value = next.text;
      onBody(next.text);
    }
  }
  el.setSelectionRange(next.selection.start, next.selection.end);
}

const SHORTCUTS: Record<string, ToolAction | "link"> = {
  b: { kind: "inline", mark: "bold" },
  i: { kind: "inline", mark: "italic" },
  k: "link",
};

export function usePostToolbar(onBody: (body: string) => void): PostToolbarApi {
  const area = useRef<HTMLTextAreaElement | null>(null);
  const [linking, setLinking] = useState<Selection | null>(null);

  const selectionOf = (el: HTMLTextAreaElement): Selection => ({ start: el.selectionStart, end: el.selectionEnd });

  const commit = (make: (text: string, sel: Selection) => Edited, at?: Selection) => {
    const el = area.current;
    if (el === null) return;
    replaceIn(el, make(el.value, at ?? selectionOf(el)), onBody);
  };

  const run = (action: ToolAction) => {
    switch (action.kind) {
      case "inline": return commit((t, s) => wrap(t, s, action.mark, inlinePlaceholder(action.mark)));
      case "line": return commit((t, s) => toggleLines(t, s, action.mark));
      case "rule": return commit(insertRule);
      case "ink": return commit((t, s) => ink(t, s, action.color, tr("上色的字")));
    }
  };

  const openLink = () => {
    const el = area.current;
    if (el !== null) setLinking(selectionOf(el));
  };

  const applyLink = (url: string) => {
    const target = linkTarget(url);
    if (linking === null || target === null) return;
    commit((t, s) => link(t, s, target, tr("連結文字")), linking);
    setLinking(null);
  };

  const cancelLink = () => {
    setLinking(null);
    area.current?.focus();
  };

  const insertPhotoAt = (id: string) => commit((t, s) => {
    const made = insertPhoto(t, s.end, id);
    return { text: made.text, selection: { start: made.caret, end: made.caret } };
  });

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.metaKey || e.ctrlKey) || e.shiftKey || e.altKey) return;
    const action = SHORTCUTS[e.key.toLowerCase()];
    if (action === undefined) return;
    e.preventDefault();
    if (action === "link") openLink();
    else run(action);
  };

  return { area, linking: linking !== null, run, openLink, applyLink, cancelLink, insertPhoto: insertPhotoAt, onKeyDown };
}
