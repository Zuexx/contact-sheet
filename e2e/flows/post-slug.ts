import { existsSync, readFileSync } from "node:fs";
import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { addOrigin, commitAll, makeRepo, postFile, pushMain, sixPhotos, writePost } from "../repo.ts";

const DRAFT = "---\ntitle: 草稿這篇\ndate: 2026-12-09T09:00+08:00\ndraft: true\n---\n內文\n";

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  writePost(repo, "kyoto", "---\ntitle: 京都\ndate: 2026-12-01T09:00+08:00\n---\n已發布\n");
  commitAll(repo, "post");
  addOrigin(repo);
  writePost(repo, "draft-one", DRAFT);
  await openRepo(repo);

  await s.click(".mode-switch button", "文章");
  await s.click(".post-list .post-item", "京都");
  await s.wait(".post-form .slug-note", "已發布");
  expect(await s.exec<boolean>(`return document.querySelector(".post-form input.post-slug").readOnly;`), true, "已發布的網址欄唯讀");
  log("origin/main 有的文章：網址欄唯讀，寫明已發布");
  await shot("已發布的網址");

  await s.click(".post-list .post-item", "草稿這篇");
  await s.type(".post-form input.post-slug", "Bad Name");
  await s.wait(".post-form .slug-note", "小寫英數");
  await s.type(".post-form input.post-slug", "kyoto");
  await s.wait(".post-form .slug-note", "別篇");
  log("不合規則、和別篇重複：顯示原因");

  await s.type(".post-form input.post-slug", "winter-walk");
  await s.click(".post-form button.slug-apply");
  await untilGit(() => existsSync(postFile(repo, "winter-walk")) && !existsSync(postFile(repo, "draft-one")), { css: ".post-list .post-item.current", text: "草稿這篇" }, "改網址＝改檔名");
  expect(readFileSync(postFile(repo, "winter-walk"), "utf8"), DRAFT, "改名後內容一樣");
  log("改網址：舊檔不在、新檔內容一樣");

  await s.type(".post-editor textarea.post-body", "改名後再寫\n");
  await untilGit(() => readFileSync(postFile(repo, "winter-walk"), "utf8").endsWith("---\n改名後再寫\n"), { css: ".post-status", text: "已存" }, "改名後自動存寫到新檔");
  expect(existsSync(postFile(repo, "draft-one")), false, "沒有把舊檔寫回來");
  log("改名後打字存到新檔");

  await s.type(".post-form input.post-slug", "winter-walk-2");
  await s.exec(`document.querySelector(".post-form input.post-slug").blur();`);
  await untilGit(() => existsSync(postFile(repo, "winter-walk-2")) && !existsSync(postFile(repo, "winter-walk")), { css: ".post-list .post-item.current", text: "草稿這篇" }, "離開網址欄就套用");
  log("網址欄打完離開，不用按改網址也會改檔名");

  await s.type(".post-form input.post-slug", "Bad Name");
  commitAll(repo, "publish");
  pushMain(repo);
  await s.exec(`window.dispatchEvent(new Event("focus"));`);
  await s.wait(".post-form .slug-note", "已發布");
  expect(await s.exec<string>(`return document.querySelector(".post-form input.post-slug").value;`), "winter-walk-2", "發布後網址欄顯示真的網址，不是沒套用的字");
  log("沒套用的網址在發布後不會留在欄位裡");
};
