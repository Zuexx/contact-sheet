import type { Ctx } from "../harness.ts";
import { sleep } from "../driver.ts";
import { makeRepo, sixPhotos } from "../repo.ts";

const INFO = { current: "0.1.0", version: "0.1.1", notes: "## 第一次安裝\n- 下載 .dmg\n\n## 這一版的變更 · Changes\n\n- 修正 A\n- 新增 B" };

const pillShown = (s: Ctx["s"]) => s.exec<boolean>(`return !!document.querySelector(".update-pill");`);
const emit = (s: Ctx["s"], event: string, payload: unknown) =>
  s.exec(`return window.__TAURI_INTERNALS__.invoke("plugin:event|emit", { event: arguments[0], payload: arguments[1] });`, event, payload);

export default async ({ s, shot, openRepo, fake, log }: Ctx) => {
  await fake("update_check", null);
  await openRepo(makeRepo(sixPhotos()));
  await sleep(6000);
  if (await pillShown(s)) throw new Error("已是最新版時不該顯示新版按鈕");
  log("開啟約 5 秒後檢查；已是最新版時工具列沒有新版按鈕");

  await fake("update_check", INFO);
  await openRepo(makeRepo(sixPhotos()));
  await s.wait(".update-pill", "新版 0.1.1", 10000);
  await shot("工具列新版按鈕");
  log("有新版時工具列出現「新版 0.1.1」");

  await s.click(".update-pill");
  await s.wait(".update-dlg h3", "有新版 Contact Sheet");
  await s.wait(".update-dlg .dlg-sub", "目前 0.1.0 → 0.1.1");
  const notes = await s.exec<string[]>(`return [...document.querySelectorAll(".update-dlg .update-notes li")].map((li) => li.textContent);`);
  if (JSON.stringify(notes) !== JSON.stringify(["修正 A", "新增 B"])) throw new Error(`更新內容只列這一版的變更，拿到 ${JSON.stringify(notes)}`);
  await shot("更新對話框");
  await s.click(".update-dlg button", "稍後");
  await s.gone(".update-dlg");
  await s.wait(".update-pill", "新版 0.1.1");
  log("新版按鈕打開對話框，只列這一版的變更；「稍後」關掉，按鈕還在");

  await fake("update_install", { $reject: "更新失敗：簽章不符" });
  await s.click(".update-pill");
  await s.click(".update-dlg .primary", "更新並重新開啟");
  await s.wait(".update-dlg .error", "簽章不符");
  await s.wait(".update-dlg .primary", "重試");
  await shot("安裝失敗");
  log("安裝失敗：顯示錯誤，按鈕變重試");

  await fake("update_install", { $hold: true });
  await s.click(".update-dlg .primary", "重試");
  await s.wait(".update-dlg h3", "正在更新到 0.1.1");
  await emit(s, "update-progress", { done: 512 * 1024, total: 1024 * 1024 });
  await s.wait(".update-bar i[style*='50%']");
  await s.wait(".update-dlg .dlg-sub", "下載中 0.5 / 1.0 MB");
  await shot("下載中");
  log("下載進度跟著 update-progress 事件走");
};
