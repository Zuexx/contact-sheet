import { join } from "node:path";
import type { Ctx } from "../harness.ts";
import { addOrigin, makeRepo, refOf, setOrigin, sixPhotos } from "../repo.ts";

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  const origin = addOrigin(repo);
  setOrigin(repo, join(origin, "..", "nowhere.git"));
  await openRepo(repo);

  await s.click(".publish-btn");
  await s.click(".publish-dlg .primary", "提交並 push");
  await s.wait(".publish-dlg .unpushed", "上次 push 失敗");
  await s.wait(".publish-dlg .unpushed", "新增 2 張照片");
  await s.wait(".publish-status", "push 沒有成功");
  log("origin 不存在：push 失敗，commit 還在本機，顯示原因");
  await shot("push 失敗");

  setOrigin(repo, origin);
  await s.click(".publish-dlg button", "只重試 push");
  await untilGit(() => {
    const head = refOf(repo, "HEAD");
    return head !== null && refOf(origin, "content") === head;
  }, { css: ".publish-status", text: "等 CI" }, "修好 origin 後只重試 push");
  await s.gone(".publish-dlg .unpushed");
  log("修好 origin、只重試 push：推上去了");
  await shot("重試成功");
};
