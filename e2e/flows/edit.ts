import type { Ctx } from "../harness.ts";
import { makeRepo, readRecord, sixPhotos } from "../repo.ts";

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const photos = sixPhotos();
  const repo = makeRepo(photos);
  await openRepo(repo);

  await s.wait(".cell.unpublished", undefined);
  const target = photos[3].id;
  await s.wait(`.cell[data-id="${target}"]:not(.unpublished)`);
  log("已提交的照片沒有紅點，沒提交的有");

  await s.click(`.cell[data-id="${target}"]`);
  await s.wait(".edit .lcd", target);
  await s.type(".edit input.title", "清晨的稜線");
  await s.type(".edit textarea.caption", "第二段路。");
  await untilGit(() => {
    const r = readRecord(repo, target);
    return r.title === "清晨的稜線" && r.caption === "第二段路。";
  }, { css: `.cell.unpublished[data-id="${target}"]` }, "改標題和說明後 JSON 跟著改，這張出現紅點");
  log("打字後 JSON 的 title、caption 跟著改，不用按儲存");
  await s.wait(`.cell[data-id="${target}"] .cell-label`, "清晨的稜線");
  await shot("改標題");

  await s.click(".edit .copy");
  await s.wait(".edit .copy", "已複製");
  log("複製文章語法");
};
