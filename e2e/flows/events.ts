import type { Ctx } from "../harness.ts";

export default async ({ s, shot, reset, log }: Ctx) => {
  await reset();
  await s.wait("h1", "Contact Sheet");

  await s.type(".row input", "小明");
  await s.click(".row button", "打招呼");
  await s.wait(".greeted", "後端事件：打過 1 次招呼");
  log("後端 hello 送出 greeted 事件，畫面收到一次");

  await s.type(".row input", "小華");
  await s.click(".row button", "打招呼");
  await s.wait(".reply", "你好，小華！");
  await s.wait(".greeted", "後端事件：打過 2 次招呼");
  log("再打一次招呼，事件計數變 2");
  await shot("收到後端事件");
};
