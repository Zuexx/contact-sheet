import type { Ctx } from "../harness.ts";

export default async ({ s, shot, reset, fake, log }: Ctx) => {
  await reset();
  await s.wait("h1", "Contact Sheet");

  await fake("hello", "假的回覆：後端沒有被呼叫");
  await s.type(".row input", "小明");
  await s.click(".row button", "打招呼");
  await s.wait(".reply", "假的回覆：後端沒有被呼叫");
  log("ctx.fake 換掉 hello 的回覆");
  await shot("假回覆");

  await fake("hello", { $reject: "假的錯誤：網路斷了" });
  await s.click(".row button", "打招呼");
  await s.wait(".error", "假的錯誤：網路斷了");
  log("ctx.fake 用 $reject 讓 hello 失敗，畫面顯示錯誤");
  await shot("假錯誤");
};
