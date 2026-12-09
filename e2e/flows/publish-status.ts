import type { Ctx } from "../harness.ts";
import { addOrigin, makeRepo, refOf, sixPhotos } from "../repo.ts";

export default async ({ s, shot, openRepo, fake, untilGit, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  const origin = addOrigin(repo);
  await openRepo(repo);
  await fake("publish_progress", { remote: { kind: "Pushed", sha: "not-yet" }, checks: { kind: "Unknown" } });

  await s.click(".publish-btn");
  await s.click(".publish-dlg .primary", "提交並 push");
  await untilGit(() => refOf(origin, "content") === refOf(repo, "HEAD"), { css: ".publish-status", text: "等 CI" }, "推上去");
  const sha = refOf(repo, "HEAD");

  const reopen = async () => {
    await s.click(".publish-dlg button", "關閉");
    await s.click(".publish-btn");
  };

  await fake("publish_progress", { remote: { kind: "Pushed", sha }, checks: { kind: "Pending" } });
  await reopen();
  await s.wait(".steps .step.now", "等 CI");
  log("CI 跑中：等 CI");
  await shot("等 CI");

  await fake("publish_progress", { remote: { kind: "Pushed", sha }, checks: { kind: "Failed", url: "https://github.com/x/y/runs/1" } });
  await reopen();
  await s.wait(".publish-status", "CI 沒過");
  await s.wait(".publish-status button", "看結果");
  log("CI 沒過：狀態列有連結");
  await shot("CI 沒過");

  await fake("publish_progress", { remote: { kind: "Merged", sha }, checks: { kind: "Pending" } });
  await reopen();
  await s.wait(".publish-status", "已合併，部署中");
  log("合併了：部署中");
  await shot("已合併");

  await fake("publish_progress", { remote: { kind: "Merged", sha }, checks: { kind: "Passed" } });
  await reopen();
  await s.wait(".publish-status", "已上線");
  await s.wait(".steps .step.done", "已上線");
  log("網站的 version.txt 包含這次的 commit：已上線");
  await shot("已上線");
};
