# contact-sheet

zuexx 的照片與文字。Astro 靜態網站，部署在 Cloudflare Pages（免費）。

## 日常流程

```sh
# 1. 把相機匯出的 JPG / TIFF 丟進 inbox/
# 2. 處理照片（縮圖、轉 WebP、移除 GPS 等所有 metadata、記下拍攝參數）
npm run photos
#    → 終端機會印出 ![](photo:<id>)，直接貼進文章
# 3. 在 src/content/posts/ 新增一篇 .md（格式見 docs/post-template.md）
# 4. 本機預覽
npm run dev
# 5. 上線
git add -A && git commit -m "新文章" && git push
```

處理完的原圖會移到 `inbox/done/`。`inbox/` 不進 git，**原圖請另外備份**。

## 文章寫法

```md
---
title: 標題
date: 2026-12-05
description: 一句話摘要（選填）
cover: <photo id>        # 選填，預設用內文第一張
photos: [<id>, <id>]     # 選填，文末以印樣排列
draft: false             # true 只在 npm run dev 看得到
---

文字……

![照片說明](photo:20261130-164210-r0001201)
```

想幫單張照片加標題或說明，可以編輯 `src/data/photos/<id>.json` 裡的 `title`、`caption`。

## 新相機

`npm run photos` 遇到不認得的機型會印出 EXIF 的 Model 字串（DJI 通常是 `FC` 開頭的代號）。
把它加進 `src/data/cameras.json`（key 是 EXIF 的 Model，值是顯示名稱 `name`、網址用的 `slug`、品牌 `brand`）就會顯示成好讀的名稱。照片 JSON 存的是原始 make/model，所以這不用重新處理照片。對照不到的機型會用 make 的第一個字當品牌、model 去掉品牌當名稱。

## 調整外觀

全站樣式在 `src/styles/global.css`，最上面的變數（顏色、顆粒強度、字型、欄寬）是主要的調整點。

## 結構

| 路徑 | 內容 |
|---|---|
| `scripts/photos.mjs` | 照片處理 |
| `public/photos/<id>/` | 640 / 1280 / 2048 px WebP |
| `src/data/photos/<id>.json` | 拍攝參數、尺寸、模糊佔位圖 |
| `src/content/posts/` | 文章 |
| `src/lib/rehype-photos.mjs` | 把 `photo:<id>` 轉成 `<figure>` |
| `src/pages/` | `/` 印樣首頁、`/posts/`、`/photos/` 單張、`/cameras/` 依機身、`/rss.xml` |

## 部署（一次性設定，2026-12-09 已設好）

網址：https://zuexx.pages.dev（Cloudflare Pages 專案 `zuexx`，接 GitHub `Zuexx/contact-sheet`）。重設時照這樣填：

1. Cloudflare Dashboard → Workers & Pages → Create → **Pages** 分頁 → Connect to Git → 選 repo（出現 Deploy command 欄位代表走到 Workers，要退回去選 Pages）
2. Production branch `main`；Framework preset **Astro**；Build command `npm run build`（`site/` 用 npm）；Output `dist`；Root directory `site`
3. 環境變數 `NODE_VERSION` = `24`（`package.json` 要求 Node ≥ 22.23.4，Cloudflare 預設版本不一定夠）
4. Settings → Builds → Build watch paths 填 `site/*`（只改 app 的 commit 不重建）；Branch deployments 的 Preview 關掉（app 發布推的 `content` 分支不必多建一次）
5. 專案名稱被用掉時，改 `astro.config.mjs` 的 `site`

之後每次 `git push` 都會自動部署。

容量估算：一張照片三種尺寸大約 0.5–1MB，放 1000 張還不用擔心 GitHub 或 Cloudflare 的限制。
真的放太多了，再把 `public/photos/` 搬到 Cloudflare R2（10GB 免費、流量不計費）就好。
