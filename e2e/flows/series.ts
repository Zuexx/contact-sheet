import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { addOrigin, commitAll, idOfFile, makeOriginals, makeRepo, readRecord, readSeries, seriesFile, writeSeries, type FakePhoto } from "../repo.ts";

const choose = (css: string, value: string) => `
  const el = document.querySelector(${JSON.stringify(css)});
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, ${JSON.stringify(value)});
  el.dispatchEvent(new Event("change", { bubbles: true }));
`;

const renders: FakePhoto[] = [
  { id: "a1000000-0000-4000-8000-000000000001", file: "ComfyUI_00011_.png", taken: "2026-12-01T10:00:00", fixture: "dusk", prompt: "Taipei at night", series: "taiwan", title: "台北" },
  { id: "a1000000-0000-4000-8000-000000000002", file: "ComfyUI_00012_.png", taken: "2026-12-02T10:00:00", fixture: "amber", prompt: "Tainan temple", series: "taiwan", title: "台南" },
  { id: "a1000000-0000-4000-8000-000000000003", file: "ComfyUI_00013_.png", taken: "2026-12-03T10:00:00", fixture: "warm", prompt: "a poster of a cat", title: "貓海報" },
  { id: "a1000000-0000-4000-8000-000000000004", file: "R0001500.JPG", taken: "2026-12-04T10:00:00", fixture: "slate", title: "街角" },
];

export default async ({ s, shot, openRepo, fake, untilGit, log, mode, skip }: Ctx) => {
  if (mode === "app") return skip("要用假的檔案對話框，只在瀏覽器模式跑");
  const [taipei, tainan, cat, street] = renders.map((p) => p.id);
  const repo = makeRepo(renders);
  writeSeries(repo, [{ slug: "taiwan", name: "台灣各縣市" }]);
  commitAll(repo, "series");
  addOrigin(repo);
  await openRepo(repo);

  await s.click(`.cell[data-id="${cat}"]`);
  await s.wait(".edit .lcd", cat);
  await s.wait(".edit select.series-menu option", "Unknown（1）");
  await s.wait(".edit select.series-menu option", "台灣各縣市（2）");
  await s.wait(".edit select.series-menu option", "＋ 新主題…");
  await s.gone(".cover-row");
  log("沒有主題的生成圖：選單是 Unknown，列出台灣各縣市（2）和＋ 新主題…，沒有封面鍵");
  await shot("沒有主題");

  await s.exec(choose(".edit select.series-menu", "taiwan"));
  await untilGit(() => readRecord(repo, cat).series === "taiwan", { css: ".edit select.series-menu option", text: "台灣各縣市（3）" }, "選主題後 JSON 多 series");
  await s.wait(".cover-row .series-cover", "設為主題封面");
  log("選台灣各縣市：JSON 寫進 series、選單變（3）、出現封面鍵");

  await s.click(".cover-row .series-cover");
  await untilGit(() => readSeries(repo)[0].cover === cat, { css: ".cover-row .series-cover.on", text: "主題封面 ✓" }, "設封面寫進 series.json");
  await s.wait(".edit .hint", "再按一次改回最新一張");
  log("設為主題封面：series.json 多 cover，按鈕變綠、提示再按一次改回最新");
  await shot("主題封面");

  await s.click(".cover-row .series-cover");
  await untilGit(() => readSeries(repo)[0].cover === undefined, { css: ".cover-row .series-cover:not(.on)", text: "設為主題封面" }, "再按一次拿掉封面");
  log("再按一次：拿掉 cover");

  await s.click(".cover-row .series-rename");
  await s.wait(".new-series input.series-slug[readonly]");
  await s.wait(".new-series .hint", "已經發布，網址不能改");
  await shot("改名已發布的主題");
  await s.type(".new-series input.series-name", "台灣");
  await s.click(".new-series .primary", "儲存");
  await untilGit(() => readSeries(repo)[0].name === "台灣", { css: ".edit select.series-menu option", text: "台灣（3）" }, "改名寫進 series.json，代號不變");
  expect(readSeries(repo)[0].slug, "taiwan", "已發布的主題代號不變");
  log("已發布的主題：網址唯讀，名稱改成台灣");

  await s.click(`.cell[data-id="${tainan}"]`);
  await s.wait(".edit .lcd", tainan);
  await s.exec(choose(".edit select.series-menu", "+new"));
  await s.wait(".new-series input.series-name");
  await s.type(".new-series input.series-name", "Posters");
  await s.type(".new-series input.series-slug", "unknown");
  await s.wait(".new-series .error", "unknown 保留給沒有主題的圖");
  await s.type(".new-series input.series-slug", "taiwan");
  await s.wait(".new-series .error", "別的主題已經用了這個網址");
  await s.type(".new-series input.series-slug", "My Posters");
  await s.wait(".new-series input.series-slug[value='my-posters']");
  await s.gone(".new-series .error");
  log("網址打 unknown／taiwan 擋下並說明，打 My Posters 變成 my-posters");
  await shot("新主題");
  await s.click(".new-series .primary", "建立");
  await untilGit(() => readRecord(repo, tainan).series === "my-posters", { css: ".edit select.series-menu option", text: "Posters（1）" }, "建立後這張放進新主題");
  expect(readSeries(repo).map((x) => x.slug), ["taiwan", "my-posters"], "series.json 多一個主題");
  await s.wait(".edit select.series-menu option", "台灣（2）");
  log("建立 Posters：這張移過去，台灣剩 2 張");

  await s.click(".cover-row .series-rename");
  await s.wait(".new-series input.series-slug:not([readonly])");
  await s.type(".new-series input.series-slug", "posters");
  await s.click(".new-series .primary", "儲存");
  await untilGit(() => readRecord(repo, tainan).series === "posters", { css: ".edit select.series-menu option", text: "Posters（1）" }, "沒發布的主題可以改代號，照片跟著改");
  log("沒發布的主題改代號成 posters，照片 JSON 跟著改");

  await s.click(`.cell[data-id="${street}"]`);
  await s.wait(".edit .lcd", street);
  await s.gone(".edit select.series-menu");
  log("相機照片沒有主題選單");

  await s.click(".publish-btn");
  await s.wait(".publish-dlg ul.files li", "site/src/data/series.json");
  await s.wait(".publish-dlg .commit-msg", "更新主題");
  log("發布視窗列出 series.json，commit 訊息有「更新主題」");
  await shot("發布視窗");
  await s.click(".publish-dlg button", "關閉");
  await s.gone(".publish-dlg");

  const originals = makeOriginals();
  await fake("pick_import", [join(originals, "R0001201.JPG")]);
  await s.click(".import-btn");
  await s.click(".import-menu button", "選檔案");
  await s.wait(".dlg .primary", "匯入 1 張");
  await s.gone(".dlg select.import-series");
  log("整批都是相機照片：匯入視窗沒有主題選單");
  await s.click(".dlg button", "取消");
  await s.gone(".dlg");

  await fake("pick_import", [join(originals, "renders")]);
  await s.click(".import-btn");
  await s.click(".import-menu button", "選資料夾");
  await s.wait(".dlg .primary", "匯入 1 張");
  await s.wait(".dlg select.import-series option", "Unknown");
  expect(await s.exec<string>(`return document.querySelector(".dlg select.import-series").value;`), "", "預設 Unknown");
  await s.exec(choose(".dlg select.import-series", "+new"));
  await s.type(".dlg .new-series input.series-name", "Lighthouses");
  await s.type(".dlg .new-series input.series-slug", "lighthouses");
  await shot("匯入視窗新主題");
  await s.click(".dlg .new-series .primary", "建立");
  await s.gone(".dlg .new-series");
  expect(await s.exec<string>(`return document.querySelector(".dlg select.import-series").value;`), "lighthouses", "建立後選到新主題");
  await shot("匯入視窗選主題");
  await s.click(".dlg .primary", "匯入 1 張");
  await s.wait(".dlg h3", "匯入完成：1 張成功、0 張失敗");
  await s.click(".dlg .primary", "完成");
  const lighthouse = idOfFile(repo, "ComfyUI_00001_.png");
  expect(readRecord(repo, lighthouse).series, "lighthouses", "整批套用主題");
  await s.click(`.cell[data-id="${lighthouse}"]`);
  await s.wait(".edit select.series-menu option", "Lighthouses（1）");
  log("匯入視窗建立 Lighthouses 並整批套用");

  writeFileSync(seriesFile(repo), "{ broken");
  await openRepo(repo);
  await s.click(`.cell[data-id="${taipei}"]`);
  await s.wait(".edit .series .error", "series.json");
  await s.wait(".edit select.series-menu[disabled]");
  await s.wait(".edit select.series-menu option", "taiwan（2）");
  expect(await s.exec<string>(`return document.querySelector(".edit select.series-menu").value;`), "taiwan", "選單照樣顯示這張的代號，不是 Unknown");
  await s.gone(".cover-row");
  log("series.json 壞掉：選單旁寫明錯誤，主題操作停用");
  await shot("主題表壞掉");
};
