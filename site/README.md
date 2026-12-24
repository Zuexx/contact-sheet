# contact-sheet

zuexx 的照片與文字。Astro 靜態網站，部署在 Cloudflare Pages（免費）。

## 日常流程

照片用桌面 app「Contact Sheet」（repo 根目錄）處理和發布，不需要 Node：

1. **匯入照片**：選檔案或資料夾。app 縮圖、轉 WebP、移除 GPS 等所有 metadata、記下拍攝參數，寫進 `public/photos/` 和 `src/data/photos/`。原圖只讀，不搬、不改、不刪，**原圖請另外備份**。
2. **寫標題和說明**：在 app 的編輯欄打字就存。按「複製 `![](photo:<id>)`」貼進文章。
3. **寫文章**：在 `src/content/posts/` 新增一篇 .md（格式見 `docs/post-template.md`）。
4. **發布**：app 的「發布」只提交照片和文章三個資料夾，push 到 `content` 分支，CI 過了自動合併進 main，Cloudflare 部署。

本機預覽網站（要 Node）：

```sh
npm install
npm run dev
```

## 文章寫法

在 app 工具列的「文章」裡寫（表單、Markdown、文字框上的格式按鈕、點照片插入），存檔就是 `src/content/posts/<網址>.md`。想用別的編輯器手寫也可以，範本在 `docs/post-template.md`：

```md
---
title: 標題
date: 2026-12-05T14:30+08:00   # 帶時區；網站照 src/data/site.json 的 timeZone（台灣）顯示日期
description: 一句話摘要（選填）
cover: <photo id>        # 選填，預設用內文第一張
photos: [<id>, <id>]     # 選填，文末以印樣排列
font: serif              # 選填：serif（思源宋體）、kai（霞鶩文楷）、iansui（芫荽）；不寫是預設黑體
draft: false             # true 只在 npm run dev 看得到
---

文字……

![照片說明](photo:6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b)
```

字上色只有四種，用 `<span class="ink-accent">字</span>`（`ink-accent` 橘紅、`ink-amber` 琥珀黃、`ink-green` 綠、`ink-dim` 淡灰），app 的色塊按鈕會幫你加。字型檔來自 `@fontsource`（Google Fonts 同一份、照 unicode-range 切片），建置時跟網站一起輸出（只輸出 woff2），只有寫了 `font:` 的文章頁會載入那一款，訪客只下載頁面上用到的切片。

單張照片的標題和說明在 app 裡改（存在 `src/data/photos/<id>.json` 的 `title`、`caption`）。

## 新相機

app 匯入時遇到不認得的機型會列出 EXIF 的 Model 字串（DJI 通常是 `FC` 開頭的代號）。
把它加進 `src/data/cameras.json`（key 是 EXIF 的 Model，值是顯示名稱 `name`、網址用的 `slug`、品牌 `brand`）就會顯示成好讀的名稱。照片 JSON 存的是原始 make/model，所以這不用重新處理照片。對照不到的機型會用 make 的第一個字當品牌、model 去掉品牌當名稱。

## 調整外觀

全站樣式在 `src/styles/global.css`，最上面的變數（顏色、顆粒強度、字型、欄寬）是主要的調整點。

風格是霧面黑機身、LCD 資訊列、底片顆粒。想換風格先改 `:root` 的變數：

| 變數 | 是什麼 |
|---|---|
| `--bg` | 機身黑（頁面底色） |
| `--bg-2` | 印樣底片片基（格子底色） |
| `--fg` | 偏暖的相紙白（文字） |
| `--accent` | 唯一的強調色，只用在快門鍵般的小地方 |
| `--grain` | 底片顆粒強度，0 關閉（`body::after` 的雜訊圖） |
| `--measure` | 文字欄寬 |
| `--page` | 照片最大寬；文章裡的照片會跳出文字欄 |

`.mark::after` 是標誌旁的快門鍵，`.finder` 是取景器四角框線、`::after` 是中央對焦點。

## 結構

| 路徑 | 內容 |
|---|---|
| `public/photos/<id>/` | 640 / 1280 / 2048 px WebP |
| `src/data/photos/<id>.json` | 拍攝參數、尺寸、模糊佔位圖（app 寫的） |
| `src/data/cameras.json` | 機型對照表（app 和網站共用） |
| `src/data/site.json` | 網站網址（`astro.config.ts` 和 app 共用） |
| `src/content/posts/` | 文章 |
| `src/lib/rehype-photos.ts` | Markdown 的 `![說明](photo:<id>)` 轉成帶 srcset 與拍攝參數的 `<figure>`；單獨一行的照片會換掉外層 `<p>`（`<figure>` 不能放在 `<p>` 裡） |
| `scripts/verify-photos.ts` | `npm run build` 第一步：照片圖檔只能是乾淨的 WebP（沒有 EXIF／XMP／ICC）、JSON 只有已知欄位、圖和 JSON 對得上；不過就建置失敗，Cloudflare 不會部署 |
| `src/lib/photo-audit.ts` | 上面那個檢查的判斷（測試 `npm test`，用 Node 內建的 `node:test`） |
| `src/pages/` | `/` 印樣首頁、`/posts/`、`/photos/` 單張、`/cameras/` 依機身、`/rss.xml` |

## 部署（一次性設定，2026-12-09 已設好）

網址：https://zuexx.pages.dev（Cloudflare Pages 專案 `zuexx`，接 GitHub `Zuexx/contact-sheet`）。重設時照這樣填：

1. Cloudflare Dashboard → Workers & Pages → Create → **Pages** 分頁 → Connect to Git → 選 repo（出現 Deploy command 欄位代表走到 Workers，要退回去選 Pages）
2. Production branch `main`；Framework preset **Astro**；Build command `npm run build`（`site/` 用 npm）；Output `dist`；Root directory `site`
3. 環境變數 `NODE_VERSION` = `24`（`package.json` 要求 Node ≥ 22.23.4，Cloudflare 預設版本不一定夠）
4. Settings → Builds：Build watch paths 的 Include 填 `*`（不能空著：空的時候 GitHub 觸發的部署會建出來但永遠停在 queued，手動觸發的不受影響；2026-12-10 在 Dashboard 改時 Save 按不了，最後用 API 改）；Branch deployments 的 Preview 設成 None（app 發布推的 `content` 分支不必多建一次）
5. 專案名稱被用掉時，改 `src/data/site.json` 的 `url`（網站和 app 都讀它）

之後每次 `git push` 都會自動部署。

部署一直停在 queued、`/version.txt` 沒變：先看上面第 4 步的 Include（2026-12-09 到 12-10 就是它空著）。急著上線就在 Deployments 對 `main` 最新的 commit 按 Retry deployment，或 Create deployment 選 `main`。

## 紅筆圈和瀏覽數（Pages Functions＋D1）

單張頁的格號可以圈起來（公開「被圈 N 次」），打開單張頁記一次瀏覽（瀏覽數只有 app 帶金鑰讀得到）。程式在 `src/lib/stats.ts`，`functions/api/` 每個檔只是轉交；`public/_routes.json` 讓只有 `/api/*` 叫 Function（靜態檔不算額度）；建置產生 `dist/photo-ids.json`（API 只接受清單裡的 id）。D1 的表由 Function 第一次用到時自己建，不用貼 SQL。

### 一次性設定（user 在 Cloudflare Dashboard 做；不要 `wrangler login`）
1. Storage & Databases → D1 → Create，名稱例如 `zuexx-stats`（地區用預設）。
2. Workers & Pages → `zuexx` → Settings → Bindings → Add → D1 database：Variable name 填 `DB`，選剛剛的資料庫。只設 Production（Preview 沒用到）。
3. 同一個 Settings → Variables and Secrets → Add：Type 選 **Secret**，名稱 `STATS_KEY`，值是 32 字以上的亂數（app 做出「產生金鑰」之前，先用任何 32 字以上的亂數，之後換成 app 產生的）。金鑰不要貼進 repo、issue 或聊天。
4. Settings → Functions：如果有「額度用完時」的選項，選 **Fail open**（額度用完時靜態網站照常）。
5. Deployments → 最新那次 → **Retry deployment**（綁定和金鑰要重新部署才讀得到）。
6. 驗證（不用金鑰的部分誰都能打）：
   - `curl https://zuexx.pages.dev/api/photos/<照片 id>/` → `{"circles":0}`（還沒做第 1–5 步時是 `503 {"error":"no-database"}`）
   - `curl https://zuexx.pages.dev/api/stats/` → `401`（還沒設 `STATS_KEY` 時是 `503 {"error":"not-configured"}`）
7. app 做完「瀏覽數金鑰」後：app 設定貼上同一把金鑰。

### API（全部 `Cache-Control: no-store`，不讀 body、不設 cookie、不存 IP／UA／日期）
| 方法、路徑 | 回 |
|---|---|
| `GET /api/photos/<id>/` | `{"circles":N}` |
| `POST`／`DELETE /api/photos/<id>/circle/` | 被圈 ±1（最低 0），回 `{"circles":N}` |
| `POST /api/photos/<id>/view/` | 瀏覽 +1（bot 的 UA 不算），`204` |
| `GET /api/stats/`＋`Authorization: Bearer <STATS_KEY>` | `{"photos":{"<id>":{"views":N,"circles":M}}}`，順便刪掉網站上已經沒有的照片的列 |

id 不是 UUID 或不在 `photo-ids.json` → `404`；金鑰不對 → `401`；沒設 `STATS_KEY`（或短於 32 字）→ `503 not-configured`；沒有 `DB` → `503 no-database`；D1 錯誤（含額度用完）→ `503`。API 壞掉時單張頁照常，格號點了失敗就退回原樣。

容量估算：一張照片三種尺寸大約 0.5–1MB，放 1000 張還不用擔心 GitHub 或 Cloudflare 的限制。
真的放太多了，再把 `public/photos/` 搬到 Cloudflare R2（10GB 免費、流量不計費）就好。
