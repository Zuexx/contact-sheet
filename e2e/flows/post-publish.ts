import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname } from "node:path";
import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { addOrigin, commitAll, makeRepo, postFile, refOf, sixPhotos, writePost } from "../repo.ts";

const GONE = "5d6e7f80-91a2-4b3c-8d4e-5f60718293a4";

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const photos = sixPhotos().map((p) => ({ ...p, published: true }));
  const repo = makeRepo(photos);
  writePost(repo, "old", `---\ntitle: 舊文章\ndate: 2026-12-01T09:00+08:00\n---\n\n![](photo:${photos[2].id})\n`);
  commitAll(repo, "old post");
  const origin = addOrigin(repo);
  writePost(repo, "trip", `---\ntitle: 旅行\ndate: 2026-12-05T09:00+08:00\ndraft: true\n---\n\n![](photo:${GONE})\n`);
  writePost(repo, "empty", `---\ntitle: ""\ndate: 2026-12-06T09:00+08:00\nfont: comic\n---\n\n<span class="ink-pink">粉</span>\n`);
  mkdirSync(dirname(postFile(repo, "2019/kyoto")), { recursive: true });
  writePost(repo, "2019/kyoto", `---\ntitle: 京都\ndate: 2019-03-04 10:00:00 +0800\n---\n\n![x][r]\n\n[r]: ./kyoto.jpg\n`);
  await openRepo(repo);

  await s.click(".publish-btn");
  await s.wait(".publish-dlg .post-problems li[data-post=trip]", `〈旅行〉：找不到照片 ${GONE}`);
  await s.wait(".publish-dlg .post-problems li[data-post=empty]", "empty：沒有標題");
  await s.wait(".publish-dlg .post-problems li[data-post=empty]", "不認得的字型 comic");
  await s.wait(".publish-dlg .post-warnings li[data-post=empty]", "不認得的顏色 ink-pink");
  await s.wait(".publish-dlg .post-problems li[data-post='2019/kyoto']", "圖片 ./kyoto.jpg 不是照片");
  await s.wait(".publish-dlg .post-warnings li[data-post='2019/kyoto']", "日期 2019-03-04 10:00:00 +0800");
  await s.wait(".publish-dlg .primary:disabled", "提交並 push");
  log("發布視窗列出哪篇、什麼問題，發布鍵停用；不認得的顏色只提醒；子資料夾裡的文章也檢查（參考式本機圖片擋下、Jekyll 日期只提醒）");
  await shot("發布前檢查");
  await s.click(".publish-dlg button", "關閉");

  rmSync(dirname(postFile(repo, "2019/kyoto")), { recursive: true });
  writePost(repo, "empty", `---\ntitle: 有標題了\ndate: 2026/12/06\nfont: kai\n---\n\n<span class="ink-dim">灰</span>\n`);
  await s.click(".publish-btn");
  await s.gone(".publish-dlg .post-problems li[data-post=empty]");
  await s.gone(".publish-dlg li[data-post='2019/kyoto']");
  await s.gone(".publish-dlg .post-warnings li", "ink-pink");
  await s.wait(".publish-dlg .post-warnings li[data-post=empty]", "日期 2026/12/06");
  await s.wait(".publish-dlg .post-problems li[data-post=trip]");
  log("在 app 外修好一篇（日期改成 2026/12/06），重開視窗重讀：只剩另一篇擋下，日期只提醒");
  await s.click(".publish-dlg button", "關閉");

  await s.click(".mode-switch button", "文章");
  await s.exec(`window.dispatchEvent(new Event("focus"));`);
  await s.click(".post-list .post-item[data-name=empty]", "有標題了");
  await s.wait("input.post-date.mono");
  await s.click(".publish-btn");
  await s.click(".publish-dlg .post-warnings li[data-post=empty] .fix-date", "改成 2026-12-06T00:00");
  await s.gone(".publish-dlg .post-warnings li[data-post=empty]");
  expect(/\ndate: 2026-12-06T00:00[+-]\d\d:\d\d\n/.test(readFileSync(postFile(repo, "empty"), "utf8")), true, "日期改成標準格式寫進檔案");
  await s.click(".publish-dlg button", "關閉");
  await s.wait("input.post-date[type=datetime-local]");
  const local = await s.exec<string>(`return document.querySelector("input.post-date").value;`);
  expect(local, "2026-12-06T00:00", "編輯器裡的日期跟著更新");
  await s.exec(`const el = document.querySelector(".post-body"); el.focus(); el.setSelectionRange(el.value.length, el.value.length); document.execCommand("insertText", false, "補一句");`);
  await untilGit(() => readFileSync(postFile(repo, "empty"), "utf8").includes("補一句"), { css: ".post-status", text: "已存" }, "改完日期接著打字");
  await s.gone(".post-conflict");
  log("發布視窗按「改成 2026-12-06T00:00」：檔案的日期換成標準格式、提醒消失；開著的那篇跟著更新，接著打字照常存，沒有衝突");

  await s.click(".post-list .post-item", "旅行");
  await s.wait(".post-form input.post-title");
  await s.type(".post-editor textarea.post-body", `\n![](photo:${photos[0].id})\n`);
  await untilGit(() => readFileSync(postFile(repo, "trip"), "utf8").includes(photos[0].id), { css: ".post-status", text: "已存" }, "換成存在的照片");

  await s.click(".publish-btn");
  await s.wait(".publish-dlg .commit-msg", "新增 2 篇文章");
  await s.gone(".publish-dlg .post-problems");
  await s.gone(".publish-dlg .post-warnings");
  await s.wait(".publish-dlg .draft-note", "草稿在 GitHub 上看得到，網站上看不到");
  await s.wait(".publish-dlg .draft-note li[data-post=trip]", "〈旅行〉");
  await s.gone(".publish-dlg .draft-note li[data-post=empty]");
  log("修好後沒有擋下的問題、也沒有提醒，可以按；列出草稿提醒，commit 訊息說新增 2 篇");
  await shot("草稿提醒");

  await s.click(".publish-dlg .primary", "提交並 push");
  await untilGit(() => {
    const head = refOf(repo, "HEAD");
    return head !== null && refOf(origin, "content") === head;
  }, { css: ".publish-status", text: "等 CI" }, "發布到本機 bare repo 的 content");
  await s.wait(".publish-dlg .nothing", "沒有要發布的改動");
  await s.gone(".publish-dlg .draft-note");
  const subject = execGitSubject(repo);
  expect(subject, "新增 2 篇文章", "commit 訊息");
  log("推到 content；提交後草稿提醒消失");
};

function execGitSubject(repo: string): string {
  return execFileSync("git", ["log", "-1", "--format=%s"], { cwd: repo }).toString().trim();
}
