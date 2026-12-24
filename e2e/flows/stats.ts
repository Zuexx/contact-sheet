import type { Ctx } from "../harness.ts";
import { poll } from "../driver.ts";
import { makeRepo, sixPhotos } from "../repo.ts";

const photos = sixPhotos();
const [r1201, r1208, misty, , dusk, oldest] = photos.map((p) => p.id);
const STATS = {
  photos: [
    { id: r1201, views: 12, circles: 3 },
    { id: misty, views: 40, circles: 9 },
    { id: dusk, views: 25, circles: 0 },
    { id: oldest, views: 30, circles: 3 },
  ],
};

const order = (s: Ctx["s"]) => s.exec<string[]>(`return [...document.querySelectorAll(".grid .cell")].map((c) => c.dataset.id);`);
const dayRows = (s: Ctx["s"]) => s.exec<number>(`return document.querySelectorAll(".grid .day").length;`);
const pickSort = (s: Ctx["s"], value: string) =>
  s.exec(
    `const el = document.querySelector(".sort-wrap select");
     Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, arguments[0]);
     el.dispatchEvent(new Event("change", { bubbles: true }));
     return true;`,
    value,
  );

function expectOrder(got: string[], want: string[], what: string) {
  if (JSON.stringify(got.slice(0, want.length)) !== JSON.stringify(want)) throw new Error(`${what}：拿到 ${JSON.stringify(got)}`);
}

export default async ({ s, shot, openRepo, fake, log }: Ctx) => {
  await fake("read_stats", STATS);
  await openRepo(makeRepo(photos));
  await s.click(`.cell[data-id="${r1201}"]`);
  await s.wait(".edit .stats-line", "看過 12 · 被圈 3");
  await s.click(`.cell[data-id="${r1208}"]`);
  await s.wait(".edit .stats-line", "看過 0 · 被圈 0");
  await shot("編輯欄的次數");
  log("編輯欄顯示「看過 N · 被圈 M」，沒有資料的照片是 0");

  await pickSort(s, "circles");
  await poll(async () => (await dayRows(s)) === 0, 10000, () => "照次數排時還有日期列");
  expectOrder(await order(s), [misty, r1201, oldest, dusk], "最多圈：被圈多的在前，同次數照時間");
  await shot("最多圈");
  log("「最多圈」：被圈最多的在第一張，沒有日期列");

  await pickSort(s, "underseen");
  await poll(async () => (await order(s))[0] === dusk, 10000, () => "看過多、圈得少的第一張不是河口黃昏");
  expectOrder(await order(s), [dusk, oldest, misty], "看過多、圈得少：看過 20 次以上照比例由低到高");
  log("「看過多、圈得少」：只有看過 20 次以上的照比例排在前面");

  await pickSort(s, "taken");
  await poll(async () => (await dayRows(s)) > 0, 10000, () => "切回拍攝時間後日期列沒回來");
  expectOrder(await order(s), [r1208, r1201], "拍攝時間：新到舊");
  log("切回「拍攝時間」日期列回來");

  await fake("read_stats", { $reject: { kind: "WrongKey" } });
  await s.click(".sort-wrap .stats-refresh");
  await s.wait(".edit .stats-line.off", "瀏覽數金鑰和網站的 STATS_KEY 不一樣");
  await s.type(".edit .title", "還是能改");
  await poll(async () => (await s.exec<string>(`return document.querySelector(".edit .title").value;`)).includes("還是能改"), 10000, () => "讀不到次數時標題改不了");
  await shot("讀不到次數");
  log("讀不到時編輯欄寫原因，其他欄位照常能改");

  await s.click(".toolbar .settings-btn");
  await s.wait(".stats-key-state", "未設定");
  await s.click(".stats-key button", "產生金鑰");
  await s.wait(".stats-key-new code");
  const key = await s.exec<string>(`return document.querySelector(".stats-key-new code").textContent;`);
  if (!/^[A-Za-z0-9_-]{43}$/.test(key)) throw new Error(`產生的金鑰格式不對：${key}`);
  await s.wait(".stats-key-state", "已設定");
  await shot("設定的瀏覽數金鑰");
  await s.click(".toolbar .settings-btn");
  await s.click(".toolbar .settings-btn");
  await s.wait(".stats-key-state", "已設定");
  await s.gone(".stats-key-new");
  log("產生金鑰只顯示一次；重開設定只說「已設定」");
};
