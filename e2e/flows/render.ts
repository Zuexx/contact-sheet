import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { addOrigin, idOfFile, makeOriginals, makeRepo, readRecord } from "../repo.ts";

const PROMPT = "a lighthouse in fog, cinematic light\n\nsecond paragraph";

export default async ({ s, shot, openRepo, fake, untilGit, log, mode, skip }: Ctx) => {
  if (mode === "app") return skip("要用假的檔案對話框，只在瀏覽器模式跑");
  const originals = makeOriginals();
  const repo = makeRepo([]);
  addOrigin(repo);
  await openRepo(repo);
  await s.wait(".grid.empty");

  await fake("pick_import", [join(originals, "renders")]);
  await s.click(".import-btn");
  await s.click(".import-menu button", "選資料夾");
  await s.wait(".dlg h3", "匯入 2 張照片");
  await s.wait(`.dlg-row.New[data-source="ComfyUI_00001_.png"]`);
  await s.wait(`.dlg-row.Unsupported[data-source="ComfyUI_00002_.png"] .row-status`, "不認得的節點 `easy positive`");
  await s.wait(".dlg .primary", "匯入 1 張");
  log("生成的圖列成新照片；讀不到 prompt 的那張列表時就是 ✗，寫出節點名稱");
  await shot("匯入生成的圖");

  await s.click(".dlg .primary", "匯入 1 張");
  await s.wait(".dlg h3", "匯入完成：1 張成功、0 張失敗");
  await s.gone(".dlg-note.warn");
  log("匯入成功，沒有列進「不認得的機型」");
  await s.click(".dlg .primary", "完成");

  const id = idOfFile(repo, "ComfyUI_00001_.png");
  const stored = JSON.parse(readFileSync(join(repo, "site/src/data/photos", `${id}.json`), "utf8")) as Record<string, unknown>;
  expect(stored.render, { tool: "ComfyUI", prompt: PROMPT }, "JSON 只存 tool 和 prompt");
  expect([stored.make, stored.model], ["ComfyUI", ""], "make 是 ComfyUI、model 空白");

  await s.wait(`.cell[data-id="${id}"] .render-mark`, "GEN");
  await s.wait(`.cell[data-id="${id}"] .cell-label`, "ComfyUI · —");
  log("格狀那格右上角有 GEN，下面寫 ComfyUI");
  await shot("格狀的生成圖");

  await s.click(`.cell[data-id="${id}"]`);
  await s.keys("Enter");
  await s.wait(".single-side .lcd", "ComfyUI · 768×1152");
  await s.wait(".single-side pre.prompt", "second paragraph");
  expect(await s.text(".single-side pre.prompt"), PROMPT, "prompt 保留換行");
  await s.gone(".single-side .prompt-label + textarea");
  await s.wait(`.strip .thumb[data-id="${id}"] .render-mark`, "GEN");
  log("單張：資訊欄顯示 ComfyUI 和尺寸，prompt 唯讀、保留換行；縮圖列也有 GEN");
  await shot("單張的生成圖");

  await s.type(".single-side .edit input.title", "霧中的燈塔");
  await untilGit(() => readRecord(repo, id).title === "霧中的燈塔", { css: `.strip .thumb[data-id="${id}"]`, text: "" }, "生成的圖也能改標題");
  const after = JSON.parse(readFileSync(join(repo, "site/src/data/photos", `${id}.json`), "utf8")) as Record<string, unknown>;
  expect(after.render, { tool: "ComfyUI", prompt: PROMPT }, "改標題後 prompt 還在");

  await s.click(".publish-btn");
  await s.wait(".publish-dlg ul.files li", `site/public/photos/${id}/`);
  await s.wait(".publish-dlg ul.files li", `site/src/data/photos/${id}.json`);
  log("改標題後 prompt 還在；發布視窗列出這張");
  await shot("發布視窗列出生成圖");
};
