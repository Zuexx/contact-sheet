import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "../harness.ts";
import { dataFile, makeRepo, sixPhotos } from "../repo.ts";

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const photos = sixPhotos();
  const repo = makeRepo(photos);
  const used = photos[2].id;
  const unused = photos[3].id;
  writeFileSync(join(repo, "site", "src", "content", "posts", "ridge.md"), `---\ntitle: 稜線\ncover: ${used}\n---\n\n![](photo:${used})\n`);
  await openRepo(repo);

  await s.click(`.cell[data-id="${used}"]`);
  await s.click(".edit .remove-btn");
  await s.wait(".edit .remove-confirm", "原圖不會動");
  await s.click(".edit .remove-confirm button", "移除");
  await s.wait(".edit .remove-blocked li", "ridge.md");
  if (!existsSync(dataFile(repo, used))) throw new Error("被文章用到的照片不該被刪");
  log("被文章用到：擋下來，列出 ridge.md，檔案還在");
  await shot("移除被擋下");

  await s.click(`.cell[data-id="${unused}"]`);
  await s.click(".edit .remove-btn");
  await s.click(".edit .remove-confirm button", "移除");
  const images = join(repo, "site", "public", "photos", unused);
  await untilGit(() => !existsSync(dataFile(repo, unused)) && !existsSync(images), { css: ".toolbar .count", text: "5 張" }, "移除後 JSON 和圖片資料夾都刪掉");
  await s.gone(`.cell[data-id="${unused}"]`);
  await s.wait(`.cell.current[data-id="${used}"]`);
  log("沒被用到的照片：JSON 和圖片資料夾都刪了，格狀少一張，停在下一張");
  await shot("移除後");
};
