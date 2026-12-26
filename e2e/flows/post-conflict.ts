import { readFileSync } from "node:fs";
import type { Ctx } from "../harness.ts";
import { poll } from "../driver.ts";
import { expect } from "../expect.ts";
import { makeRepo, postFile, sixPhotos, writePost } from "../repo.ts";

const ORIGINAL = "---\ntitle: 稜線\ndate: 2026-12-05T09:00+08:00\n---\n原本的內文\n";

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  writePost(repo, "ridge", ORIGINAL);
  await openRepo(repo);
  const read = () => readFileSync(postFile(repo, "ridge"), "utf8");
  const body = () => s.exec<string>(`return document.querySelector(".post-body").value;`);

  await s.click(".mode-switch button", "文章");
  await s.click(".post-list .post-item", "稜線");
  await s.wait(".post-form input.post-title");
  expect(await body(), "原本的內文\n", "打開文章：文字框是內文");

  await s.type(".post-editor textarea.post-body", "app 先存一次\n");
  await untilGit(() => read().endsWith("---\napp 先存一次\n"), { css: ".post-status", text: "已存" }, "打字後自動存");

  writePost(repo, "ridge", ORIGINAL.replace("原本的內文", "VS Code 改的"));
  await s.type(".post-editor textarea.post-body", "app 寫的\n");
  await s.wait(".post-conflict", "這篇在 app 外被改過");
  expect(read().includes("VS Code 改的"), true, "衝突時不蓋掉外面的版本");
  log("外面改檔後在 app 打字：出現「這篇在 app 外被改過」，檔案沒被蓋掉");
  await shot("衝突");

  await s.click(".post-conflict button", "用 app 裡的版本");
  await untilGit(() => read().endsWith("---\napp 寫的\n"), { css: ".post-status", text: "已存" }, "選 app 的版本後寫進檔案");
  await s.gone(".post-conflict");
  log("選「用 app 裡的版本」：檔案變成 app 的內容");

  writePost(repo, "ridge", ORIGINAL.replace("原本的內文", "又在外面改了"));
  await s.type(".post-editor textarea.post-body", "app 第二次\n");
  await s.wait(".post-conflict", "這篇在 app 外被改過");
  await s.click(".post-conflict button", "用檔案裡的版本");
  await s.gone(".post-conflict");
  expect(await body(), "又在外面改了\n", "選檔案的版本：文字框換成檔案內容");
  expect(read().includes("又在外面改了"), true, "檔案沒被動");
  log("選「用檔案裡的版本」：文字框換成檔案內容，檔案不動");

  await s.type(".post-editor textarea.post-body", "接著寫\n");
  await untilGit(() => read().endsWith("---\n接著寫\n"), { css: ".post-status", text: "已存" }, "選完版本後自動存恢復");
  log("之後打字照常自動存");

  writePost(repo, "ridge", ORIGINAL.replace("原本的內文", "存好後外面又改"));
  await s.exec(`window.dispatchEvent(new Event("focus"));`);
  await poll(async () => (await body()) === "存好後外面又改\n", 5000, () => "回到前景沒有重讀檔案");
  expect(read().includes("存好後外面又改"), true, "重讀不寫檔");
  log("已存的狀態回到前景：重讀檔案，文字框換成外面改的內容");
};
