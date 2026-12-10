# 桌面 app 第一版：匯入、編輯、發布

日期：2026-12-09。grill-me 定案，畫面小樣 `design/app-main.html`。

## 為什麼做
發照片現在要記指令（`npm run photos`）、手改 JSON、`git add -A` 再 push。容易提交到不該提交的東西，原圖會被搬到 `inbox/done/`，而且每台機器都要裝 Node 和 240 MB 的 `site/node_modules`。

## 目標
在 Mac 上只開一個 app 就能把照片放上網站：匯入照片 → 寫標題和說明 → 發布。不需要 Node，也不用打指令。

## 第一版做
1. **匯入照片**：選檔案或資料夾，Rust 處理成網站要的格式。
2. **編輯**照片標題和說明。
3. **從網站移除**照片。
4. **發布**：commit 並 push。
5. **複製 `![](photo:<id>)`**，讓你貼進文章。

## 不做（之後的版本）
- 寫文章、在文章裡插入照片。文章還是用編輯器寫 `site/src/content/posts/*.md`。
- 本機預覽網站。
- HEIC。
- 照片搬到 R2。記在 PLAN.md 待辦。
- 針對 Windows 調整。Windows 只要求能建置、`e2e:browser` 能跑。

## 反目標（絕不能發生）
- 原圖被修改、搬走或刪除。
- 網站上的檔案帶 GPS、序號或任何 EXIF、XMP、ICC metadata。
- 發布時提交了照片和文章以外的檔案。
- 匯入到一半當掉，留下只做一半的照片。

## 預設
- 平台：macOS。
- repo 位置：第一次開啟時選 contact-sheet 資料夾，必須有 `site/src/data/photos`，選定後記住，設定裡可以改。
- 照片 id：隨機 UUID v4（小寫、帶 `-`，例如 `3f2b8c1e-9a4d-4e7f-8b21-6c0d5e9a1f47`）。user 2026-12-10 改：原本的「日期-時間-檔名」不見得能識別照片，中文檔名同一秒拍還會撞。id 在第一次匯入時產生，之後不變（網址 `/photos/<id>/` 和文章的 `photo:<id>` 都靠它）。
- 拍攝時間：取 EXIF 的 DateTimeOriginal，沒有的話依序用 CreateDate、檔案修改時間。
- 接受的格式：JPG、TIFF、PNG、WebP。

## 行為

### 照片處理（Rust，取代 `site/scripts/photos.mjs`）
- 讀取：用 `image` 解碼，用 `kamadak-exif` 讀 EXIF，依 EXIF 方向轉正。
- 色彩：如果照片內嵌不是 sRGB 的 ICC 描述檔，用 `lcms2` 轉成 sRGB。
- 縮放：用 `fast_image_resize` 輸出長邊 640／960／1280／2048 px（960 是 user 2026-12-10 加的：手機 3 倍螢幕的格子原本只能挑 1280，首頁 LCP 約 4 秒）（不放大），存成 WebP，品質 82（`webp` crate，內含 libwebp）。輸出檔不帶任何 metadata。
- JSON：`site/src/data/photos/<id>.json`，欄位和現在的格式相同：id、file、taken、width、height、sizes、placeholder（24 px WebP 的 data URI）、color（主色）、make、model、lens、focal、focal35、aperture、shutter、iso、ev、title、caption。
- 寫入順序：先寫到 `site/public/photos/.tmp-<id>/`，檢查輸出檔沒有 metadata，再改名成 `<id>/`，最後寫 JSON。檢查沒過就刪掉這張的輸出並回報錯誤。app 開啟時清掉殘留的 `.tmp-*`。
- 平行處理：多張照片用 rayon 同時處理，可以取消，已經完成的照片保留。
- 不認得的機型（相機表裡沒有的）：處理完列出來，提示補在 `site/src/data/cameras.json`。相機表從 `site/src/lib/cameras.mjs` 搬到這份 JSON，`cameras.mjs` 改成讀它，Rust 和網站讀同一份（user 2026-12-09 確認）。

### 匯入流程
- 選檔案或資料夾，資料夾不往下層找。列出每一張照片：「新照片」，或「已經匯入過」，後者可以選略過（預設）或取代。
- 「已經匯入過」的判斷：已匯入的照片 JSON 裡，拍攝時間（`taken`）、原始檔名（`file`）、機型（`make`、`model`）都一樣，就是同一張（user 2026-12-10 選的）。只讀 EXIF，不算整個檔案的雜湊（user 確認：雜湊要讀完整個檔案太慢，而且修過圖、改過 metadata 就認不出來）。在 Lightroom 修完重新輸出的同一張認得出來，可以取代。同一批裡這幾個都一樣的算「同批重複」。
- 取代：沿用原本的 id，重新產生圖片，保留原本的 title 和 caption。
- 處理中逐張顯示結果：✓ 已移除 metadata，或 ✗ 加上原因（例如不支援的格式）。

### 主畫面
- 有兩種模式，隨時可以切換，共用同一張「目前這張」：
  - **格狀**（小樣 A）：依拍攝日分組，右側是編輯欄。
  - **單張**（小樣 C）：大圖加底部的照片條，用 ← → 換張。
- 切換：工具列的兩個切換鍵；格狀模式按 Enter 或雙擊進入單張，Esc 回到格狀。
- 工具列顯示照片張數和總大小。到 3,000 張時提醒 Cloudflare 一次部署最多 20,000 個檔案，以及 GitHub 建議的 repo 大小。
- 還沒發布的照片右上角有紅點，發布鍵上顯示待發布的改動數。
- 標題和說明改了就立刻寫進 JSON，不另外按儲存。
- 格狀模式用虛擬捲動，縮圖讀 `640.webp`。

### 從網站移除
- 刪掉 `site/public/photos/<id>/` 和 JSON，原圖不碰。
- 如果有文章用到這張照片（文章檔案裡任何地方出現這個 id，涵蓋內文的 `photo:<id>` 和 frontmatter 的 `cover`、`photos`），列出這些文章並擋下移除（user 2026-12-09 確認：用字串比對，不解析 YAML）。

### 發布
- 只 stage 這三個地方：`site/src/data/photos/`、`site/public/photos/`、`site/src/content/posts/`。
- 其他沒提交的檔案只列出來，不會被提交。
- commit 訊息自動產生，例如「新增 3 張照片、更新 2 則說明、移除 1 張照片」。
- commit 在本機 main 上，push 到遠端的 `content` 分支（`git push origin main:content`），不直接推 main。GitHub Actions 收到 `content` 的 push 後跑 CI，開 `content` → `main` 的 PR 並設自動合併（merge commit），CI 全過就自動合進 main，Cloudflare 再部署。
- 發布視窗顯示「等 CI（約 N 分鐘）→ 已合併 → 已上線」的狀態（已上線＝網站 `/version.txt` 的 commit 包含這次發布，2026-12-09 實作時改的：Cloudflare 沒回報到 GitHub）；下次開啟或發布前，本機 main 先 `git pull --ff-only`（merge commit 的父節點是本機那個 commit，所以一定能快轉）。
- push 失敗（沒網路、被拒）時，commit 留在本機，顯示原因，並提供「只重試 push」。
- 本機比遠端新時，下次打開發布視窗會提醒。
- 發布前不跑 `astro build`，由 Cloudflare 建置，建置失敗時線上保留舊版。

### 隨這一版一起改
- 刪掉 `site/scripts/photos.mjs`、`npm run photos`、`site/inbox/` 流程，從 `site/package.json` 移除 sharp 和 exifr。改寫 `site/README.md` 的日常流程和結構表。
- `.gitignore` 加上 `site/public/photos/.tmp-*/`。

## 部署與 GitHub（等 user 建 repo 後）
- main 開分支保護，CI 檢查全過才能合併，管理員也一樣（2026-12-09 改成這樣：原本讓管理員可以略過好讓 app 直接 push，但 app 和 agent 是同一個帳號，等於 agent 也能繞過 CI）。
- 開 repo 設定的「Allow auto-merge」和「Allow GitHub Actions to create and approve pull requests」。
- 用 `GITHUB_TOKEN` 開的 PR 不會觸發其他 workflow，所以 `test.yml` 要在 push 到 `content` 時就跑；必要檢查認的是 commit SHA，`content` 那次跑的結果就算數。
- 只動到照片和文章三個資料夾的 commit，CI 要快（目標 5 分鐘內）：Rust、e2e 這類 job 照樣要回報結果（必要檢查不能缺），但偵測到只有內容改動時直接通過，只跑 `site` 建置。

## 怎麼驗
- `pnpm test:rust`：
  - id 規則（有 EXIF 時間、沒有 EXIF 時間）。
  - 每個尺寸都有輸出，不放大小圖。
  - 帶 GPS 的測試圖處理後，輸出沒有 EXIF、XMP、GPS、ICC（並做改壞檢查：故意讓它寫入 metadata，確認測試會失敗）。
  - Adobe RGB 的測試圖會轉成 sRGB。
  - 轉正方向。
  - 處理途中失敗時，不會留下 `<id>/` 或 JSON。
  - 原圖的 hash 在處理前後相同。
  - 取代時保留 title 和 caption。
  - 被文章用到的照片不能移除。
  - 發布只 stage 那三個地方。
  - push 失敗時 commit 還在。
- `pnpm test`：commit 訊息的產生、格狀依拍攝日分組。
- `pnpm e2e:browser` 流程：
  - 第一次開啟選 repo。
  - 匯入，其中有重複的照片。
  - 編輯標題後 JSON 跟著改。
  - 在 A 和 C 之間切換，目前這張不變。
  - 移除照片，以及被擋下的情況。
  - 發布到本機的 bare repo，以及 push 失敗後重試。
  - 1,000 張假資料：開啟不超過 1 秒，捲動不卡。
- `cd site && npm run check`：網站照樣建置過。用 1,000 張假資料量一次 `astro build` 的時間，記在這份規格。
  - 2026-12-09 實測（Mac、Astro 7.4）：1,000 張照片＋10 篇文章（每篇 5 張），`astro build` 11.1 秒，產生 1,015 頁。
- 沒在真 app 驗過、列進驗收清單的：原生的檔案對話框、選資料夾、記住 repo 位置、push 到真的 GitHub。
