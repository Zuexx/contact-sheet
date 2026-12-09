import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { sleep } from "../driver.ts";
import { makeRepo, sixPhotos } from "../repo.ts";

export default async ({ s, shot, openRepo, log }: Ctx) => {
  await openRepo(makeRepo(sixPhotos()));
  await s.wait("h1", "Contact Sheet");
  await s.wait(".toolbar .count", "6 張");
  log("開啟：工具列顯示 6 張");
  await shot("啟動");

  await s.click(".lang-btn");
  await s.wait(".lang-menu button", "跟系統（目前是");
  await s.click(".lang-menu button", "English");
  await sleep(800);
  await s.wait(".toolbar .count", "6 photos");
  expect(await s.exec("return document.documentElement.lang;"), "en", "html lang 跟著換");
  log("🌐 選 English：介面變英文");
  await shot("英文");
};
