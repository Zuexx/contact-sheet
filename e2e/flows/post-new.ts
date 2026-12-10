import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Ctx } from "../harness.ts";
import { sleep } from "../driver.ts";
import { expect } from "../expect.ts";
import { makeRepo, postFile, sixPhotos } from "../repo.ts";

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export default async ({ s, shot, openRepo, untilGit, log }: Ctx) => {
  const repo = makeRepo(sixPhotos());
  await openRepo(repo);
  const posts = dirname(postFile(repo, "x"));

  await s.click(".mode-switch button", "文章");
  await s.wait(".posts .post-empty");
  await s.click(".posts .new-post");
  await s.wait(".post-editor textarea.post-body");
  await sleep(1200);
  expect(readdirSync(posts), [], "按新文章不打字：沒有檔案");
  log("按「新文章」不打字，posts/ 還是空的");
  await shot("新文章");

  const slug = today();
  await s.type(".post-editor textarea.post-body", "第一段。\n");
  await untilGit(() => existsSync(postFile(repo, slug)), { css: ".post-list .post-item.current", text: "草稿" }, "打字後建檔，列表出現這篇、標草稿");
  await untilGit(() => readFileSync(postFile(repo, slug), "utf8").endsWith("---\n第一段。\n"), { css: ".post-status", text: "已存" }, "內文寫進檔案");
  const text = readFileSync(postFile(repo, slug), "utf8");
  const front = /^---\ntitle: ""\ndate: (\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[+-]\d{2}:\d{2})\ndraft: true\n---\n第一段。\n$/.exec(text);
  if (!front) throw new Error(`檔案內容不對：${JSON.stringify(text)}`);
  expect(front[1].slice(0, 10), slug, "日期是今天");
  log(`打字 0.5 秒後建檔 ${slug}.md：title 空、date 帶時區、draft: true、內文`);

  await s.type(".post-form input.post-title", "第一篇");
  await untilGit(() => readFileSync(postFile(repo, slug), "utf8").startsWith("---\ntitle: 第一篇\n"), { css: ".post-list .post-item.current", text: "第一篇" }, "改標題寫進 frontmatter");
  expect(readFileSync(postFile(repo, slug), "utf8").endsWith("---\n第一段。\n"), true, "改標題後內文不變");
  log("改標題：frontmatter 跟著改，內文不變，列表顯示標題");
  await shot("寫了一篇");

  await s.click(".posts .new-post");
  await s.type(".post-editor textarea.post-body", "第二篇");
  await untilGit(() => existsSync(postFile(repo, `${slug}-2`)), { css: ".post-list .post-item.current", text: "草稿" }, "同一天第二篇的網址加 -2");
  expect(existsSync(join(posts, `${slug}.md`)), true, "第一篇還在");
  log(`同一天第二篇：${slug}-2.md`);
};
