import { existsSync, readFileSync } from "node:fs";
import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { makeRepo, postFile, sixPhotos } from "../repo.ts";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  await openRepo(repo);
  const slug = today();
  const file = () => readFileSync(postFile(repo, slug), "utf8");
  const body = () => file().replace(/^---\n[\s\S]*?\n---\n/, "");
  const saved = (want: string, why: string) => untilGit(() => existsSync(postFile(repo, slug)) && body() === want, { css: ".post-status", text: "已存" }, why);

  const append = (t: string) => s.exec(`const el = document.querySelector(".post-body"); el.focus(); el.setSelectionRange(el.value.length, el.value.length); document.execCommand("insertText", false, ${JSON.stringify(t)});`);
  const select = (word: string) => s.exec(`const el = document.querySelector(".post-body"); el.focus(); const at = el.value.indexOf(arguments[0]); el.setSelectionRange(at, at + arguments[0].length);`, word);
  const caretAtEnd = () => s.exec(`const el = document.querySelector(".post-body"); el.focus(); el.setSelectionRange(el.value.length, el.value.length);`);

  await s.click(".mode-switch button", "文章");
  await s.click(".posts .new-post");
  await s.wait(".post-toolbar .tb-bold");
  await append("今天去海邊。很冷。");
  await saved("今天去海邊。很冷。", "打字建檔");

  await select("海邊");
  await s.click(".post-toolbar .tb-bold");
  await saved("今天去**海邊**。很冷。", "選取後按粗體");
  log("選「海邊」按 B：**海邊**");

  await s.keys("Control", "b");
  await saved("今天去海邊。很冷。", "Ctrl+B 再按一次拿掉");
  await s.keys("Control", "b");
  await saved("今天去**海邊**。很冷。", "Ctrl+B 再加回去");
  log("Ctrl+B：拿掉、再加回去（選取停在字上）");

  await select("很冷");
  await s.click(".post-toolbar .tb-ink-accent");
  await saved('今天去**海邊**。<span class="ink-accent">很冷</span>。', "選取後按橘紅");
  await s.click(".post-toolbar .tb-ink-green");
  await saved('今天去**海邊**。<span class="ink-green">很冷</span>。', "換成綠色");
  log("選「很冷」按橘紅、再按綠：class 換成 ink-green");

  await s.exec(`document.querySelector(".post-body").focus(); document.execCommand("undo");`);
  await saved('今天去**海邊**。<span class="ink-accent">很冷</span>。', "⌘Z 回到上一步");
  log("按鈕改的字可以復原（undo）");

  await select("今天");
  await s.click(".post-toolbar .tb-link-btn");
  await s.type("#post-link-url", "https://zuexx.pages.dev/");
  await s.keys("Enter");
  await saved('[今天](https://zuexx.pages.dev/)去**海邊**。<span class="ink-accent">很冷</span>。', "連結");
  await s.gone("#post-link-url");
  log("選「今天」按連結、貼網址：[今天](網址)");

  await append("\n風很大\n浪很高");
  await select("風很大\n浪很高");
  await s.click(".post-toolbar .tb-ul");
  await caretAtEnd();
  await s.click(".post-toolbar .tb-rule");
  await saved('[今天](https://zuexx.pages.dev/)去**海邊**。<span class="ink-accent">很冷</span>。\n- 風很大\n- 浪很高\n\n---\n\n', "清單＋分隔線");
  log("兩行按清單、結尾按分隔線");

  await s.exec(`const el = document.querySelector("#post-font");
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, "kai");
    el.dispatchEvent(new Event("change", { bubbles: true }));`);
  await untilGit(() => /\nfont: kai\ndraft: true\n---\n/.test(file()), { css: ".post-status", text: "已存" }, "選字型寫進 frontmatter");
  expect(body().startsWith("[今天]"), true, "改字型內文不變");
  log("字型選霞鶩文楷：frontmatter 多 font: kai（在 draft 前面）");

  await select("海邊");
  await shot("工具列");
};
