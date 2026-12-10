import { existsSync } from "node:fs";
import type { Ctx } from "../harness.ts";
import { makeRepo, postFile, sixPhotos, writePost } from "../repo.ts";

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  writePost(repo, "newer", "---\ntitle: 新的\ndate: 2026-12-08T09:00+08:00\n---\n新\n");
  writePost(repo, "older", "---\ntitle: 舊的\ndate: 2026-12-01T09:00+08:00\n---\n舊\n");
  await openRepo(repo);

  await s.click(".mode-switch button", "文章");
  await s.click(".post-list .post-item", "新的");
  await s.click(".post-editor .post-delete");
  await s.wait(".post-delete-confirm", "照片不會被刪");
  await shot("刪除確認");
  await s.click(".post-delete-confirm button", "取消");
  await s.gone(".post-delete-confirm");
  if (!existsSync(postFile(repo, "newer"))) throw new Error("取消後不該刪檔");
  log("確認視窗寫明已發布會從網站拿掉、照片不會被刪；取消不刪");

  await s.click(".post-editor .post-delete");
  await s.click(".post-delete-confirm button", "刪除");
  await untilGit(() => !existsSync(postFile(repo, "newer")), { css: ".post-list .post-item.current", text: "舊的" }, "刪掉後停在下一篇");
  await s.gone(".post-list .post-item", "新的");
  if (!existsSync(postFile(repo, "older"))) throw new Error("另一篇不該被刪");
  log("刪除：檔案不見、另一篇還在、停在下一篇");
};
