import { readFileSync } from "node:fs";
import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { makeRepo, postFile, sixPhotos, writePost } from "../repo.ts";

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  writePost(repo, "broken-date", "---\ntitle: 壞日期\ndate: 0NaN-NaN-NaNTNaN:NaN+NaN:NaN\ndraft: true\n---\n內文\n");
  await openRepo(repo);
  const read = () => readFileSync(postFile(repo, "broken-date"), "utf8");
  const value = (css: string) => s.exec<string>(`return document.querySelector(${JSON.stringify(css)}).value;`);

  await s.click(".mode-switch button", "文章");
  await s.click(".post-list .post-item", "壞日期");
  await s.wait(".post-form .date-note", "認不得這個日期");
  await shot("認不得的日期");
  await s.type("#post-date", "");
  for (const key of "2020-01-20T00:37+08:00") await s.keys(key);
  await untilGit(() => read().includes("\ndate: 2020-01-20T00:37+08:00\n"), { css: "input.post-date[type=datetime-local]" }, "認不得的日期可以直接改字");
  log("日期壞掉（0NaN-…）時可以一個字一個字打回來，打完整才換回日期欄");

  await s.exec(`const el = document.querySelector(".post-body"); el.focus(); el.setSelectionRange(0, 2);`);
  await s.click(".post-toolbar .tb-link-btn");
  await s.type("#post-link-url", "javascript:alert(1)");
  await s.wait(".tb-link-note");
  expect(await s.exec<boolean>(`return document.querySelector(".tb-link button.primary").disabled;`), true, "javascript: 不能加");
  await s.type("#post-link-url", "example.com");
  await s.keys("Enter");
  await untilGit(() => read().includes("[內文](https://example.com)"), { css: ".post-status", text: "已存" }, "沒寫 https:// 自動補上");
  log("連結：javascript: 擋下，example.com 補成 https://example.com");

  await s.type(".post-form input.post-slug", "First Roll_2");
  expect(await value(".post-form input.post-slug"), "first-roll-2", "網址欄：大寫變小寫、空白和 _ 變 -");
  log("網址欄打 First Roll_2 → first-roll-2");

  expect(await s.exec<string>(`return getComputedStyle(document.querySelector(".post-delete")).borderTopStyle;`), "solid", "刪除鍵有外框");
  await shot("防呆");
};
