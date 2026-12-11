import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Ctx } from "../harness.ts";
import { expect } from "../expect.ts";
import { makeRepo, postFile, sixPhotos, writePost } from "../repo.ts";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  writePost(repo, "2019-05-03", "---\ntitle: 那天早上\ndate: 2019-05-03T08:00+08:00\ndraft: true\n---\n早上\n");
  await openRepo(repo);
  const posts = dirname(postFile(repo, "x"));
  const setDate = (local: string) => s.exec(`const el = document.querySelector("#post-date");
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, ${JSON.stringify(local)});
    el.dispatchEvent(new Event("input", { bubbles: true }));`);
  const only = (names: string[], what: string) => expect(readdirSync(posts).sort(), names.map((n) => `${n}.md`).sort(), what);

  await s.click(".mode-switch button", "文章");
  await s.click(".posts .new-post");
  await s.wait(".post-editor textarea.post-body");
  await setDate("2019-05-03T21:30");
  await untilGit(() => existsSync(postFile(repo, "2019-05-03-2")), { css: ".post-list .post-item.current", text: "草稿" }, "新文章改日期：網址跟著換，那天已有就加 -2");
  only(["2019-05-03", "2019-05-03-2"], "沒留下今天日期的檔");
  expect(await s.exec<string>(`return document.querySelector("#post-slug").value;`), "2019-05-03-2", "網址欄跟著換");
  expect(readFileSync(postFile(repo, "2019-05-03-2"), "utf8").includes("\ndate: 2019-05-03T21:30"), true, "日期寫進檔案");
  log("還沒打字就改日期：網址從今天換成 2019-05-03-2");

  await setDate("2018-11-20T09:00");
  await untilGit(() => existsSync(postFile(repo, "2018-11-20")), { css: ".post-status", text: "已存" }, "已建檔、沒發布：再改日期就改檔名");
  only(["2019-05-03", "2018-11-20"], "舊檔名不在");
  log("已建檔的草稿再改日期：改名成 2018-11-20");

  await setDate("2018-11-20T22:00");
  await untilGit(() => readFileSync(postFile(repo, "2018-11-20"), "utf8").includes("\ndate: 2018-11-20T22:00"), { css: ".post-status", text: "已存" }, "同一天只改時間");
  only(["2019-05-03", "2018-11-20"], "同一天只改時間：網址不變");

  await s.type(".post-form input.post-slug", "autumn-walk");
  await s.click(".post-form button.slug-apply");
  await untilGit(() => existsSync(postFile(repo, "autumn-walk")), { css: ".post-status", text: "已存" }, "自己改網址");
  await setDate("2017-01-02T09:00");
  await untilGit(() => readFileSync(postFile(repo, "autumn-walk"), "utf8").includes("\ndate: 2017-01-02T09:00"), { css: ".post-status", text: "已存" }, "自己取的網址再改日期");
  only(["2019-05-03", "autumn-walk"], "自己取的網址不跟日期換");
  log(`自己取的網址不跟日期換；整個流程沒有留下 ${today()}.md`);
  await shot("網址跟著日期");
};
