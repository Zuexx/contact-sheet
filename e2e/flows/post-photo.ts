import { existsSync, readFileSync, writeFileSync } from "node:fs";
import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { makeRepo, manyPhotos, postFile, sixPhotos } from "../repo.ts";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const MANY = 1000;

export default async ({ s, shot, openRepo, untilGit, reset, log }: Ctx) => {
  const photos = sixPhotos();
  const repo = makeRepo(photos);
  await openRepo(repo);
  const slug = today();
  const file = () => readFileSync(postFile(repo, slug), "utf8");
  const body = () => file().replace(/^---\n[\s\S]*?\n---\n/, "");
  const saved = (ok: () => boolean, why: string) => untilGit(() => existsSync(postFile(repo, slug)) && ok(), { css: ".post-status", text: "已存" }, why);

  const append = (t: string) => s.exec(`const el = document.querySelector(".post-body"); el.focus(); el.setSelectionRange(el.value.length, el.value.length); document.execCommand("insertText", false, ${JSON.stringify(t)});`);
  const caretAfter = (word: string) => s.exec(`const el = document.querySelector(".post-body"); el.focus(); const at = el.value.indexOf(arguments[0]) + arguments[0].length; el.setSelectionRange(at, at);`, word);
  const cell = (id: string) => `.post-strip .strip-cell[data-id="${id}"]`;

  await s.click(".mode-switch button", "文章");
  await s.click(".posts .new-post");
  await s.wait(`${cell(photos[0].id)} img`);
  const order = await s.exec<string[]>(`return [...document.querySelectorAll(".post-strip .strip-cell")].map((c) => c.dataset.id);`);
  expect(order, [...photos].sort((a, b) => b.taken.localeCompare(a.taken)).map((p) => p.id), "照片條新到舊、全部照片");
  log("照片條列出 6 張，新到舊");

  await append("海邊很冷。\n第二段");
  await saved(() => body() === "海邊很冷。\n第二段", "打字建檔");

  await caretAfter("海邊");
  await s.click(`${cell(photos[2].id)} .strip-frame`);
  await saved(() => body() === `海邊很冷。\n\n![](photo:${photos[2].id})\n\n第二段`, "點照片插在游標那一行之後、自成一段");
  log("游標在第一行中間點照片：插在那行之後，前後空一行");
  await s.wait(`${cell(photos[2].id)}.in-body .strip-badge`, "內文");

  await s.exec(`document.querySelector(".post-body").focus(); document.execCommand("undo");`);
  await saved(() => body() === "海邊很冷。\n第二段", "⌘Z 拿掉插入的照片");
  log("插入照片可以復原（undo）");

  await s.click(".post-toolbar .tb-photo");
  await s.wait(".post-strip.picking .strip-hint", "點一張照片");
  await caretAfter("第二段");
  await shot("插入圖片：點一張");
  await s.click(`${cell(photos[4].id)} .strip-frame`);
  await saved(() => body() === `海邊很冷。\n第二段\n\n![](photo:${photos[4].id})\n\n`, "工具列「插入圖片」→ 點照片插在結尾");
  await s.gone(".post-strip.picking");
  log("工具列「插入圖片」：照片條提示，點一張插入後提示消失");

  await s.click(`${cell(photos[0].id)} .strip-cover`);
  await saved(() => file().includes(`\ncover: ${photos[0].id}\n`), "設為封面");
  await s.wait(`${cell(photos[0].id)} .strip-cover`, "✓ 封面");
  await s.click(`${cell(photos[1].id)} .strip-print`);
  await s.click(`${cell(photos[3].id)} .strip-print`);
  await saved(() => file().includes(`\nphotos:\n  - ${photos[1].id}\n  - ${photos[3].id}\n`), "加到文末印樣兩張");
  expect(body(), `海邊很冷。\n第二段\n\n![](photo:${photos[4].id})\n\n`, "改封面、印樣時內文不變");
  await s.wait(`.post-cover .form-thumb[data-id="${photos[0].id}"] img`);
  await s.wait(`.post-photos .form-thumb[data-id="${photos[1].id}"] img`);
  await s.wait(`.post-photos .form-thumb[data-id="${photos[3].id}"] img`);
  log("「設為封面」「加到文末印樣」寫進 frontmatter、表單顯示縮圖");

  await s.click(`.post-photos li:first-child .thumb-later`);
  await saved(() => file().includes(`\nphotos:\n  - ${photos[3].id}\n  - ${photos[1].id}\n`), "文末印樣往後移");
  await s.click(`.post-photos li:last-child .thumb-earlier`);
  await saved(() => file().includes(`\nphotos:\n  - ${photos[1].id}\n  - ${photos[3].id}\n`), "文末印樣往前移");
  log("文末印樣縮圖的 ← → 換順序");

  await s.click(".post-strip .strip-mine");
  await s.gone(`${cell(photos[2].id)}`);
  const mine = await s.exec<string[]>(`return [...document.querySelectorAll(".post-strip .strip-cell")].map((c) => c.dataset.id);`);
  const wanted = new Set([photos[0].id, photos[1].id, photos[3].id, photos[4].id]);
  expect(mine, order.filter((id) => wanted.has(id)), "只看這篇用到的：封面、印樣、內文");
  log("「只看這篇用到的」剩 4 張（封面、2 張印樣、內文 1 張）");
  await shot("照片條");

  const missing = "00000000-0000-4000-8000-000000000000";
  writeFileSync(postFile(repo, slug), file().replace(`cover: ${photos[0].id}`, `cover: ${missing}`).replace(`  - ${photos[3].id}\n`, `  - ${photos[3].id}\n  - ${missing}\n`));
  await s.exec(`window.dispatchEvent(new Event("focus"));`);
  await s.wait(`.post-cover .form-thumb.missing[data-id="${missing}"]`, "找不到");
  await s.wait(`.post-photos .form-thumb.missing[data-id="${missing}"]`, "找不到");
  log("照片庫沒有的 id：表單的格子寫「找不到」");
  await shot("表單縮圖：找不到");

  await s.click(".post-photos li:last-child .thumb-remove");
  await saved(() => !file().includes(`  - ${missing}`), "從文末印樣拿掉");
  await s.click(".post-cover .thumb-remove");
  await saved(() => !file().includes("cover:"), "清掉封面");
  await s.wait(".post-cover .dim", "沒設定");
  log("× 拿掉印樣、清掉封面");

  const many = manyPhotos(MANY);
  await openRepo(makeRepo(many));
  await reset();
  await s.wait(".cell img");
  const t0 = await s.exec<number>("return performance.now();");
  await s.click(".mode-switch button", "文章");
  await s.click(".posts .new-post");
  await s.wait(`${cell(many[0].id)} img`);
  const ms = Math.round((await s.exec<number>("return performance.now();")) - t0);
  const drawn = await s.exec<number>(`return document.querySelectorAll(".post-strip .strip-cell").length;`);
  log(`${MANY} 張：切到文章模式、開新文章到照片條第一張縮圖出現 ${ms} ms，畫了 ${drawn} 格`);
  expect(drawn < 40, true, `照片條虛擬捲動：只畫看得到的（畫了 ${drawn} 格）`);
  await s.exec(`const g = document.querySelector(".strip-scroll"); g.scrollLeft = g.scrollWidth;`);
  await s.wait(`${cell(many[MANY - 1].id)} img`);
  log("照片條捲到底：最舊的一張畫出來了");
  await shot("1000 張照片條");
};
