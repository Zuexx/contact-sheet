import { mkdirSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "../harness.ts";
import { app } from "../app.ts";
import { makeRepo, sixPhotos } from "../repo.ts";

export default async ({ s, shot, reset, fake, log }: Ctx) => {
  await fake("get_settings", { repo: null });
  await reset();
  await s.wait(".first-run h1", "Contact Sheet");
  await s.wait(".first-run button", "選擇資料夾");
  log("還沒選過 repo：顯示第一次開啟的畫面");
  await shot("第一次開啟");

  mkdirSync(app.tmpRoot, { recursive: true });
  const wrong = mkdtempSync(join(app.tmpRoot, "not-repo-"));
  await fake("pick_folder", wrong);
  await s.click(".first-run button", "選擇資料夾");
  await s.wait(".first-run .error", "site/src/data/photos");
  log("選錯資料夾：說明要選 contact-sheet 資料夾");
  await shot("選錯資料夾");

  await fake("pick_folder", null);
  await s.click(".first-run button", "選擇資料夾");
  await s.wait(".first-run .error", "site/src/data/photos");
  log("對話框按取消：畫面不變");

  const repo = makeRepo(sixPhotos());
  await fake("pick_folder", repo);
  await s.click(".first-run button", "選擇資料夾");
  await s.wait(".toolbar .count", "6 張");
  await s.wait(".cell");
  log("選對資料夾：進到格狀畫面");

  await s.exec(`const all = JSON.parse(sessionStorage.getItem(arguments[0]) ?? "{}");
    delete all.get_settings;
    sessionStorage.setItem(arguments[0], JSON.stringify(all));`, app.fakesKey);
  await reset();
  await s.wait(".toolbar .count", "6 張");
  log("重新開啟：記得選過的資料夾");

  await s.click(".toolbar .settings-btn");
  await s.wait(".settings .repo-path", repo);
  log("設定裡看得到目前的資料夾，可以換");
  await shot("設定");
};
