import type { Ctx } from "../harness.ts";
import { makeRepo, sixPhotos, writePost } from "../repo.ts";

const post = (title: string, front: string, body: string) => `---\ntitle: ${title}\ndate: 2026-12-05T09:00+08:00\n${front}---\n${body}`;

export default async ({ s, shot, openRepo, log }: Ctx) => {
  const photos = sixPhotos();
  const repo = makeRepo(photos);
  const [, , moss, sand, dusk] = photos;
  writePost(repo, "aa", post("山上", "", `\n![](photo:${moss.id})\n`));
  writePost(repo, "bb", post("黃昏", `cover: ${moss.id}\n`, "\n只有封面\n"));
  writePost(repo, "cc", post("別篇", "", `\n![](photo:${dusk.id})\n`));
  await openRepo(repo);
  const append = (t: string) => s.exec(`const el = document.querySelector(".post-body"); el.focus(); el.setSelectionRange(el.value.length, el.value.length); document.execCommand("insertText", false, ${JSON.stringify(t)});`);

  await s.click(`.grid .cell[data-id="${moss.id}"]`);
  await s.wait(".edit .used-in-post", "〈山上〉");
  await s.wait(".edit .used-in-post", "〈黃昏〉");
  await s.gone(".edit .used-in-post", "〈別篇〉");
  log("格狀的編輯欄：內文和封面用到的文章都列出來");
  await shot("格狀：用在");

  await s.click(`.grid .cell[data-id="${sand.id}"]`);
  await s.gone(".edit .used-in");
  await s.click(".mode-switch button", "單張");
  await s.click(`.strip .thumb[data-id="${moss.id}"]`);
  await s.click(".single .used-in-post", "〈黃昏〉");
  await s.wait(".mode-switch button.on", "文章");
  await s.wait(".post-item.current", "黃昏");
  await s.wait(".post-form input.post-title");
  const title = await s.exec<string>(`return document.querySelector(".post-form input.post-title").value;`);
  if (title !== "黃昏") throw new Error(`跳到的文章標題是 ${JSON.stringify(title)}`);
  log("單張的「用在」點了切到文章模式、打開那篇");
  await shot("跳到那篇");

  await append(`\n![](photo:${sand.id})\n`);
  await s.wait(".post-status", "已存");
  await s.click(".mode-switch button", "格狀");
  await s.click(`.grid .cell[data-id="${sand.id}"]`);
  await s.wait(".edit .used-in-post", "〈黃昏〉");
  log("在文章裡插入照片、切回格狀：那張的「用在」跟著更新");

  await s.click(".edit .used-in-post", "〈黃昏〉");
  await s.wait(".post-item.current", "黃昏");
  await s.click(".mode-switch button", "格狀");
  await s.click(`.grid .cell[data-id="${dusk.id}"]`);
  await s.click(".edit .used-in-post", "〈別篇〉");
  await s.wait(".post-item.current", "別篇");
  log("從格狀再跳到另一篇（文章模式已經開著一篇）");
};
