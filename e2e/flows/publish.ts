import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { addOrigin, makeRepo, refOf, sixPhotos } from "../repo.ts";

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const photos = sixPhotos();
  const repo = makeRepo(photos);
  const origin = addOrigin(repo);
  const mainBefore = refOf(origin, "main");
  writeFileSync(join(repo, "README.md"), "changed outside the app\n");
  await openRepo(repo);
  await s.wait(".publish-btn .badge", "2");
  log("兩張沒提交的照片：發布鍵上是 2");

  await s.click(".publish-btn");
  await s.wait(".publish-dlg .commit-msg", "新增 2 張照片");
  await s.wait(".publish-dlg ul.files li", `site/public/photos/${photos[0].id}/`);
  await s.wait(".publish-dlg ul.outside li", "README.md");
  log("發布視窗：commit 訊息、要提交的檔案、範圍外的 README.md");
  await shot("發布視窗");

  await s.click(".publish-dlg .primary", "提交並 push");
  await untilGit(() => {
    const head = refOf(repo, "HEAD");
    return head !== null && refOf(origin, "content") === head;
  }, { css: ".publish-status", text: "等 CI" }, "提交後推到 origin 的 content");
  expect(refOf(origin, "main"), mainBefore, "origin 的 main 沒被動");
  await s.gone(".cell.unpublished");
  await s.wait(".publish-dlg .nothing", "沒有要發布的改動");
  await s.wait(".publish-dlg ul.outside li", "README.md");
  log("推到 content、main 沒動；紅點消失；README.md 還是沒提交");
  await shot("已推上去");
};
