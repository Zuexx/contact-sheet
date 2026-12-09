import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { makeRepo, manyPhotos } from "../repo.ts";

const COUNT = 1000;

export default async ({ s, shot, openRepo, reset, log }: Ctx) => {
  const photos = manyPhotos(COUNT);
  await openRepo(makeRepo(photos));
  await reset();
  await s.wait(".cell img");
  const ms = await s.exec<number>("return performance.now();");
  log(`${COUNT} 張：開啟到第一列縮圖出現 ${Math.round(ms)} ms`);
  expect(ms <= 1000, true, `開啟到第一列出現要在 1 秒內（實際 ${Math.round(ms)} ms）`);
  await s.wait(".toolbar .count", `${COUNT.toLocaleString("en-US")} 張`);

  const rendered = await s.exec<number>(`return document.querySelectorAll(".cell").length;`);
  expect(rendered < 200, true, `虛擬捲動：只畫看得到的（畫了 ${rendered} 格）`);
  await shot("開啟");

  const last = photos[photos.length - 1].id;
  await s.exec(`const g = document.querySelector(".grid"); g.scrollTop = g.scrollHeight;`);
  await s.wait(`.cell[data-id="${last}"] img`);
  log("捲到底：最舊的一張畫出來了");
  await shot("捲到底");

  await s.exec(`document.querySelector(".grid").scrollTop = 0;`);
  await s.wait(`.cell[data-id="${photos[0].id}"] img`);
  log("捲回頂端");
  await shot("捲回頂端");
};
