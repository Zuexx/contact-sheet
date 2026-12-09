import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { addOrigin, commitOutsideContent, makeRepo, refOf, sixPhotos } from "../repo.ts";

export default async ({ s, shot, openRepo, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  const origin = addOrigin(repo);
  commitOutsideContent(repo, "local code change");
  await openRepo(repo);

  await s.click(".publish-btn");
  await s.wait(".publish-dlg .blocked li", "local code change");
  await s.wait(".publish-dlg .primary:disabled", "提交並 push");
  await s.gone(".publish-dlg .unpushed");
  await s.gone(".publish-dlg button", "只重試 push");
  await s.gone(".publish-status", "push 沒有成功");
  expect(refOf(origin, "content"), null, "origin 沒有 content 分支");
  log("本機 main 有程式 commit：列出它、不能發布、不說成 push 失敗");
  await shot("擋下發布");
};
