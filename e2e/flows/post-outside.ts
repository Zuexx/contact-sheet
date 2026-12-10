import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Ctx } from "../harness.ts";
import { poll } from "../driver.ts";
import { expect } from "../expect.ts";
import { commitAll, makeRepo, postFile, sixPhotos, writePost } from "../repo.ts";

const post = (title: string, body: string) => `---\ntitle: ${title}\ndate: 2026-12-05T09:00+08:00\n---\n${body}\n`;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  writePost(repo, "aa", post("甲", "甲的內文"));
  writePost(repo, "bb", post("乙", "乙的內文"));
  writePost(repo, "cc", post("丙", "丙的內文"));
  commitAll(repo, "posts");
  await openRepo(repo);
  const read = (name: string) => readFileSync(postFile(repo, name), "utf8");
  const body = () => s.exec<string>(`return document.querySelector(".post-body").value;`);
  const append = (t: string) => s.exec(`const el = document.querySelector(".post-body"); el.focus(); el.setSelectionRange(el.value.length, el.value.length); document.execCommand("insertText", false, ${JSON.stringify(t)});`);
  const badge = () => s.exec<string>(`return document.querySelector(".publish-btn .badge")?.textContent ?? "0";`);
  const focus = () => s.exec(`window.dispatchEvent(new Event("focus"));`);
  const until = async (probe: () => Promise<string>, want: string, why: string) => {
    let seen = "";
    await poll(async () => (seen = await probe()) === want, 5000, () => `${why}：${JSON.stringify(seen)}`);
  };

  await s.click(".mode-switch button", "文章");
  await s.click(".post-list .post-item", "甲");
  await s.wait(".post-form input.post-title");
  expect(await badge(), "0", "一開始沒有待發布");
  await append("X");
  await untilGit(() => read("aa").endsWith("甲的內文\nX"), { css: ".publish-btn .badge", text: "1" }, "改一個字：待發布 1");
  await s.type(".post-editor textarea.post-body", "甲的內文\n");
  await untilGit(() => read("aa") === post("甲", "甲的內文"), { css: ".post-status", text: "已存" }, "改回原樣寫回檔案");
  await until(badge, "0", "改回原樣後的待發布數");
  log("改了又改回原樣：待發布數回到 0");

  await s.click(".mode-switch button", "格狀");
  writePost(repo, "bb", post("乙", "VS Code 寫了一整段"));
  writePost(repo, "aa", post("甲", "甲在外面也改了"));
  await focus();
  await s.click(".mode-switch button", "文章");
  await until(body, "甲在外面也改了\n", "在格狀時外面改了目前這篇，回到文章模式的文字框");
  log("在格狀時外面改了目前這篇，回到前景、切回文章：文字框是新的內容");
  await s.click(".post-list .post-item", "乙");
  await until(body, "VS Code 寫了一整段\n", "點開在格狀時被外面改過的那篇的文字框");
  log("在格狀時外面改了別篇，點開那篇：文字框是新的內容");

  writePost(repo, "cc", post("丙", "沒有回到前景也改了"));
  await append("再加一句");
  await s.click(".post-list .post-item", "丙");
  await until(body, "沒有回到前景也改了\n", "目前這篇沒存完時外面改了別篇，點開那篇的文字框");
  expect(read("bb").endsWith("VS Code 寫了一整段\n再加一句"), true, "切走前存好原本那篇");
  log("目前這篇有沒存的字時外面改了別篇，點開那篇：先存好原本那篇，新開的是檔案的內容");
  await shot("外面改過的文章");

  const slug = today();
  await s.click(".posts .new-post");
  await s.wait(".post-editor textarea.post-body");
  writeFileSync(postFile(repo, slug), post("外面的", "先建的"));
  writeFileSync(postFile(repo, `${slug}-2`), post("外面的二", "也先建的"));
  await append("新的");
  await untilGit(() => existsSync(postFile(repo, `${slug}-3`)), { css: ".post-list .post-item.current", text: "草稿" }, "網址和 -2 都被外面先建：用 -3");
  expect(existsSync(postFile(repo, `${slug}-2-2`)), false, "不會變成 -2-2");
  expect(read(slug), post("外面的", "先建的"), "外面建的檔沒被動");
  expect(read(`${slug}-2`), post("外面的二", "也先建的"), "外面建的 -2 沒被動");
  log(`新文章的網址 ${slug}、${slug}-2 都被外面先建：建成 ${slug}-3`);

  copyFileSync(join(import.meta.dirname, "..", "fixtures", "posts", "big5-taipei.md"), postFile(repo, "big5"));
  await focus();
  await s.click(".post-list .post-item", "台北的雨");
  await s.wait(".post-encoding", "Big5");
  expect(await body(), "今天下雨了，走到車站。\n", "Big5 的文章解得開");
  await shot("Big5 的文章");
  await append("再寫一句。");
  await untilGit(() => read("big5") === "---\ntitle: 台北的雨\n---\n今天下雨了，走到車站。\n再寫一句。", { css: ".post-status", text: "已存" }, "Big5 的文章改過後存成 UTF-8");
  await s.gone(".post-encoding");
  log("Big5 的文章：打開看得懂、標明原本是 Big5；改一個字存成 UTF-8");
};
