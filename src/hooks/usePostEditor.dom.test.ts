import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { commands, type PostFile } from "../ipc/bindings";
import { opened } from "../postSave";
import { usePostEditor, type PostEditorApi } from "./usePostEditor";

const file = (name: string, text: string): PostFile => ({ name, text, version: `version of ${text}`, published: false, encoding: null });

let root: Root;
let host: HTMLElement;
let api: PostEditorApi;

function Harness({ expose }: { expose(api: PostEditorApi): void }) {
  const editor = usePostEditor({ saved: () => undefined, renamed: () => undefined, taken: () => new Set() });
  expose(editor);
  return createElement("textarea", { value: editor.state?.text ?? "", onChange: (e: { target: { value: string } }) => editor.edit(e.target.value) });
}

function typeAtEnd(typed: string) {
  const area = host.querySelector("textarea");
  if (area === null) throw new Error("no textarea");
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set?.call(area, area.value + typed);
  area.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  host = document.body.appendChild(document.createElement("div"));
  root = createRoot(host);
  flushSync(() => root.render(createElement(Harness, { expose: (next) => { api = next; } })));
  flushSync(() => api.open(opened(file("ridge", "原本"))));
});

afterEach(() => {
  root.unmount();
  host.remove();
  vi.restoreAllMocks();
});

it("重讀換成外面改的內容後馬上打字：存的是外面的內容加新打的字", async () => {
  const save = vi.spyOn(commands, "savePost").mockResolvedValue("next");
  const outside = file("ridge", "外面改的");
  api.reload(outside);
  typeAtEnd("字");
  await api.flush();
  expect(save.mock.calls).toEqual([["ridge", "外面改的字", outside.version]]);
});

it("換到別篇後馬上打字：不會把上一篇的內容存進這篇", async () => {
  const save = vi.spyOn(commands, "savePost").mockResolvedValue("next");
  const other = file("other", "別篇");
  api.open(opened(other));
  typeAtEnd("字");
  await api.flush();
  expect(save.mock.calls).toEqual([["other", "別篇字", other.version]]);
});
