import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { sleep } from "../driver.ts";

export default async ({ s, shot, reset, log }: Ctx) => {
  await reset();
  await s.wait("h1", "Contact Sheet");
  await shot("啟動");

  await s.type(".row input", "小明");
  await s.click(".row button", "打招呼");
  await s.wait(".reply", "你好，小明！");
  log("中文：後端回「你好，小明！」");
  await shot("中文打招呼");

  await s.click(".lang-btn");
  await s.wait(".lang-menu button", "跟系統（目前是");
  await s.click(".lang-menu button", "English");
  await sleep(800);
  await s.wait(".row button", "Say hello");
  expect(await s.exec("return document.documentElement.lang;"), "en", "html lang 跟著換");
  log("🌐 選 English：介面變英文");

  await s.type(".row input", "Ann");
  await s.click(".row button", "Say hello");
  await s.wait(".reply", "Hello, Ann!");
  log("英文：後端回 Hello, Ann!");
  await shot("英文打招呼");
};
