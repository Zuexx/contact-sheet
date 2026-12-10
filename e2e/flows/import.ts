import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { idOfFile, makeOriginals, makeRepo, readRecord } from "../repo.ts";

const fingerprint = (dir: string) =>
  readdirSync(dir).sort().map((f) => {
    const p = join(dir, f);
    return `${f} ${createHash("sha256").update(readFileSync(p)).digest("hex")} ${statSync(p).mtimeMs}`;
  });

export default async ({ s, shot, openRepo, fake, untilGit, log, mode, skip }: Ctx) => {
  if (mode === "app") return skip("要用假的檔案對話框，只在瀏覽器模式跑");
  const originals = makeOriginals();
  const before = fingerprint(originals);
  const repo = makeRepo([]);
  await openRepo(repo);
  await s.wait(".grid.empty");

  await fake("pick_import", [join(originals, "R0001201.JPG"), join(originals, "R0001208.JPG")]);
  await s.click(".import-btn");
  await s.click(".import-menu button", "選檔案");
  await s.wait(".dlg h3", "匯入 2 張照片");
  await s.click(".dlg .primary", "匯入 2 張");
  await s.wait(".dlg h3", "匯入完成：2 張成功、0 張失敗");
  await s.click(".dlg .primary", "完成");
  await s.wait(".toolbar .count", "2 張");
  log("先匯入 2 張");
  const TITLED = idOfFile(repo, "R0001201.JPG");

  await s.click(`.cell[data-id="${TITLED}"]`);
  await s.type(".edit input.title", "巷口");
  await untilGit(() => readRecord(repo, TITLED).title === "巷口", { css: `.cell[data-id="${TITLED}"] .cell-label`, text: "巷口" }, "先替其中一張寫標題");

  await fake("pick_import", [originals]);
  await s.click(".import-btn");
  await s.click(".import-menu button", "選資料夾");
  await s.wait(".dlg h3", "匯入 5 張照片");
  await s.wait(`.dlg-row.Duplicate[data-source="R0001201.JPG"] .row-status`, "已經匯入過");
  await s.wait(`.dlg-row.Duplicate[data-source="R0001208.JPG"]`);
  await s.wait(`.dlg-row.New[data-source="DJI_0042.JPG"]`);
  await s.wait(`.dlg-row.Unsupported[data-source="IMG_2231.HEIC"]`);
  await s.wait(".dlg .primary", "匯入 2 張");
  log("選整個資料夾：2 張已經匯入過（預設略過）、2 張新的、HEIC 不支援");
  await shot("匯入：有重複的照片");

  await s.click(`.dlg-row[data-source="R0001201.JPG"] .seg button`, "取代");
  await s.wait(".dlg .primary", "匯入 3 張");
  await s.click(".dlg .primary", "匯入 3 張");
  await s.wait(".dlg h3", "匯入完成：3 張成功、0 張失敗");
  await s.wait(".dlg .err", "IMG_2231.HEIC");
  await s.wait(".dlg-note.warn", "FC8482");
  log("一張選取代、兩張新的：3 張成功；HEIC 顯示 ✗；列出不認得的機型");
  await shot("匯入完成");

  expect(readRecord(repo, TITLED).title, "巷口", "取代後保留標題");
  expect(fingerprint(originals), before, "原圖的內容和修改時間都沒變");
  log("取代後標題還在；原圖沒被動過");

  await s.click(".dlg .primary", "完成");
  await s.wait(".toolbar .count", "4 張");
  expect(idOfFile(repo, "R0001201.JPG"), TITLED, "取代後 id 不變");
  await s.wait(`.cell.unpublished[data-id="${idOfFile(repo, "DJI_0042.JPG")}"] img`);
  log("關掉視窗：格狀多了新照片，都有紅點");
  await shot("匯入後的格狀");
};
