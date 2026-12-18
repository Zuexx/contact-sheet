import type { Ctx } from "../harness.ts";
import { makeRepo, readRecord, sixPhotos } from "../repo.ts";

const clickAt = (xRatio: number, yRatio: number) => `
  const el = document.querySelector(".focus-picker");
  const r = el.getBoundingClientRect();
  el.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1, clientX: r.left + r.width * ${xRatio}, clientY: r.top + r.height * ${yRatio} }));
`;

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const photos = sixPhotos();
  const repo = makeRepo(photos);
  await openRepo(repo);

  const landscape = photos[0].id;
  await s.click(`.cell[data-id="${landscape}"]`);
  await s.wait(".edit .lcd", landscape);
  await s.gone(".focus-picker");
  log("3:2 的照片網站不會裁，沒有焦點欄");

  const portrait = photos[4].id;
  await s.click(`.cell[data-id="${portrait}"]`);
  await s.wait(".edit .lcd", portrait);
  await s.wait(".focus-status", "自動：偏上");
  await s.wait(".focus-dot.auto");
  await s.gone(".focus-reset");
  log("直幅照片顯示焦點欄，預設自動偏上");

  await s.exec(clickAt(0.3, 0.7));
  await untilGit(() => {
    const f = readRecord(repo, portrait).focus;
    return f?.x === 30 && f?.y === 70;
  }, { css: `.cell.unpublished[data-id="${portrait}"]` }, "點照片後 JSON 多 focus，這張出現紅點");
  await s.wait(".focus-status", "30%, 70%");
  await s.wait(".focus-dot:not(.auto)");
  await shot("設焦點");
  log("點照片存成百分比焦點");

  await s.click(".focus-reset");
  await untilGit(() => readRecord(repo, portrait).focus === undefined, { css: `.cell[data-id="${portrait}"]` }, "改回自動後 JSON 沒有 focus");
  await s.wait(".focus-status", "自動：偏上");
  log("改回自動拿掉 focus 欄位");
};
