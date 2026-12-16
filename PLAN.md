# Contact Sheet

zuexx 的照片與文字。一個 repo 兩個部分：
- 根目錄：本機桌面工具（Tauri，從 tauri-template 開），在本機管理照片和文章，產出 `site/` 裡的檔案。
- `site/`：網站（Astro 靜態網站，用 npm），push 到 main 由 Cloudflare Pages 自動部署（Root directory 設 `site`）。日常流程見 `site/README.md`。

## 開發規則
共用的流程與規則（最高原則、grill-me → pstack、TDD、worktree、PR、實測、不寫註解）見 Home（`../`）的 `docs/workflow.md` 和 `docs/coding-standards.md`。skills 在 Home 的 `.claude/skills/`，session 從 Home 開。這裡只寫本專案專屬的：
- 測試：後端 `pnpm test:rust`（src-tauri/src/commands_tests.rs、bridge 測試 src-tauri/tests/bridge.rs）；前端純邏輯 `pnpm test`（vitest，`*.test.ts`）；網站 `cd site && npm run check`（`astro check`＋`astro build`）
- 發版：`pnpm release [patch|minor|major|X.Y.Z]`（省略＝patch），一定先問 user。見 README「發版」
- 實測：Mac、Windows 都能跑 `pnpm e2e:browser`（瀏覽器＋真的 Rust 後端）；`pnpm e2e`（真的 app）只能在 Windows 跑。說明見 README「e2e」
- 根目錄用 pnpm，`site/` 用 npm（自己的 package-lock.json，Cloudflare 照它安裝）。根目錄的 `pnpm lint` 也檢查 `site/` 的 TS（不寫註解、不用 any）
- app 和網站的介面：`site/src/data/photos/<id>.json`、`site/public/photos/<id>/`、`site/src/content/posts/*.md` 的 frontmatter、`photo:<id>` 語法。改格式時 app 和網站在同一個 PR 一起改
- grill-me 額外分支：原圖絕對不能被弄壞或弄丟（app 只讀原圖）；GPS 等 metadata 一定要移除；有沒提交的改動、push 失敗、沒網路；照片很多（上千張）時的速度和網站建置時間；同一張照片重複匯入；Cloudflare／GitHub 免費額度

## 技術路線
- app：Tauri 2（Rust 後端）＋ React + TypeScript ＋ Vite ＋ pnpm。介面文字一律 `tr("中文")`，英文放 `src/locales/en.ts`；後端訊息用 `tr!`／`trf!`
- 網站：Astro 7、TypeScript strict
- 照片 id 是隨機 UUID v4（第一次匯入時產生，之後不變）。照片處理在 app 的 Rust（`src-tauri/src/photo/`：640／960／1280／2048 px WebP、移除 metadata、記拍攝參數、模糊佔位圖）；2026-12-09 拿掉 `site/scripts/photos.mjs`

## 功能範圍（app）
- 第一版（2026-12-09 定案，規格 `docs/specs/2026-12-09-app-v1-design.md`）：匯入照片（Rust 處理，取代 `photos.mjs`）、標題／說明編輯、從網站移除、發布（commit ＋ push）、複製 `photo:<id>` 語法。只做 Mac
- 畫面（2026-12-09 定案，`design/app-main.html`）：格狀（A）和單張大圖（C）隨時切換；匯入、發布視窗照小樣
- 之後：本機預覽
- 2026-12-16 HEIC＋ComfyUI 生成的圖 grill-me 定案：規格 `docs/specs/2026-12-16-heic-comfyui-design.md`（HEIC：Mac ImageIO、Windows libheif＋libde265 不付費；ComfyUI：PNG 的 `prompt` 區塊找正向 prompt、找不到就拒絕匯入，網站獨立 `/renders/`，只存 prompt）

## 目前進度
- 2026-12-09 網站骨架：印樣首頁、文章、單張照片、機身頁、RSS、照片處理腳本。還沒有文章和照片
- 2026-12-09 合併成一個 repo：網站搬進 `site/`，根目錄用 tauri-template 產生（Contact Sheet，`dev.zuexx.contactsheet`），CI 加 `site` job
- 2026-12-09 app 第一版 grill-me 定案（規格、小樣，PR #1）；GitHub public repo、main 分支保護（管理員也不能略過）、auto-merge 已開。Cloudflare Pages 已連（`https://zuexx.pages.dev`，設定見 `site/README.md`「部署」）
- 2026-12-09 app 第一版實作計畫 `docs/plans/2026-12-09-app-v1.md`：10 個單位、一個單位一個 PR，從 1 `ci-content` 開始
- 2026-12-09 單位 1 `ci-content` 實作完（分支 `feat/ci-content`）：`.github/content-paths`、`scripts/changes.ts`、CI `changes` job＋step 層 if、`content-pr.yml`、pre-commit 略過純內容。獨立審查一條發現（main 連續 push 被取消時漏測）已修：push main 一律全測，比較範圍改由 `changes.ts` 的 `diffScope` 決定
- 2026-12-09 單位 2 `photo-process` 實作完（分支 `feat/photo-process`）：`src-tauri/src/photo/`（`record.rs`、`original.rs`、`process.rs`，測試 `process_tests.rs`、測試圖產生器 `test_images.rs`），獨立審查 6 條發現：修了 4 條（透明 PNG／WebP 保留 alpha、主色不算透明像素；壞掉的 RGB ICC 改成忽略；像素上限改成跟 sharp 一樣 2.68 億、記憶體上限跟著放寬，16-bit GFX100 TIFF 讀得了；libvips 寫的 `Exif\0\0` 開頭的 WebP EXIF 讀得到），縮放不再複製整張原圖。23 個測試＋1 個 `--release` 才跑的大圖測試
- 2026-12-09 單位 3 `photo-store` 實作完（分支 `feat/photo-store`）：`photo/store.rs`（原子寫入、當掉後收拾、改標題、移除擋下）、`settings.rs`、`publish.rs` 的待發布清單、6 個指令；相機表搬到 `site/src/data/cameras.json`。獨立審查 7 條發現全修（`.decisions/audit-photo-store.md`）：store 的寫入同一時間只跑一個（同時改標題不再報錯、Replace 不蓋掉剛改的標題）；照片沒有圖片資料夾時 Replace 失敗不留新圖；整數照 JS 寫成 `28`；不刪不認得的 `.tmp-*`；`AD` 不算待發布；照片或文章資料夾不存在時當成空的。store 41、publish 8、settings 8 個測試
- 2026-12-09 單位 4 `photo-import` 實作完（分支 `feat/photo-import`）：`photo/import.rs`（scan 只讀檔頭和 EXIF 算 id，列出新照片／已匯入／同批重複／不支援；run 用 rayon 並行、可取消、逐張事件、列出不認得的機型；同時處理的像素總數限 1.2 億），指令 `scan_import`／`run_import`／`cancel_import`。獨立審查 3 條發現全修（`.decisions/audit-photo-import.md`）：同 id 不同檔名的照片不算重複、Replace 不會蓋掉別張；取消也擋住在等額度的照片，原檔拿到額度才讀；選到 FIFO 不再卡住。import 18 個測試
- 2026-12-09 單位 5 `ui-library` 實作完（分支 `feat/ui-library`）：主畫面格狀 A（依拍攝日分組、虛擬捲動、右側編輯欄、紅點、張數與總大小、3,000 張提醒）和單張 C（大圖、照片條、← →），Enter／雙擊／Esc 和工具列切換、目前這張共用；第一次開啟選 repo、設定裡換資料夾（Rust 指令 `pick_folder`）。vitest `library.test.ts` 22 個；e2e `first-run`、`edit`、`modes`、`many`（1,000 張開啟 614 ms）
- 2026-12-09 單位 6 `ui-import` 實作完（分支 `feat/ui-import`）：匯入視窗 D（每張新增／略過／取代、同批重複、不支援、「匯入 N 張」）和 E（逐張 ✓／✗、進度、取消、不認得的機型），工具列「匯入照片…」選檔案或資料夾（Rust 指令 `pick_import`）；`cargo run --example make-fixtures` 產生測試圖。vitest `importPlan.test.ts` 12 個；e2e `import`
- 2026-12-09 單位 7 `ui-remove` 實作完（分支 `feat/ui-remove`）：編輯欄「從網站移除…」→ 確認 → `remove_photo`；被文章用到時擋下並列出文章；移除後停在下一張。vitest `removal.test.ts` 7 個；e2e `remove`
- 2026-12-09 單位 8 `publish-git` 實作完（PR #14 已合）：`publish.rs` 的 `state`／`commit`（`--only` 只提交三個資料夾）／`push`（`main:content`）／`sync_main`（只快轉），指令 `publish_state`／`publish_commit`／`publish_push`／`sync_main`；`src/commitMessage.ts`。Rust publish_git 10 個、vitest commitMessage 12 個。單位 8、9 一起獨立審查 4 條發現（`.decisions/audit-publish.md`），修 3 條：本機 main 有程式 commit 時擋下發布、列出那些 commit（原本會一起推到 `content` 被自動合併，畫面還說是 push 失敗）；commit 失敗還原 index、merge／rebase 中先擋、空錯誤補 exit code；`content` 上別台電腦的發布已合併就 `--force-with-lease` 覆蓋，沒合併用人話說明。publish_git 17 個
- 2026-12-09 單位 9 `ui-publish` 實作完（PR #15 已合）：發布鍵（待發布數）、發布視窗 F（commit 訊息、檔案、範圍外的檔案、上次 push 失敗＋只重試 push）、`publishFlow.ts` 狀態機、工具列「等 CI → 已合併 → 已上線」。CI 看 GitHub check-runs（curl、90 秒一次），已上線看網站建置時寫的 `/version.txt`（Cloudflare 沒回報到 GitHub）；網址在 `site/src/data/site.json`。Rust progress 12 個、vitest publishFlow 22 個；e2e `publish`、`push-retry`、`publish-status`。修審查：狀態機遇到 `blocked` 不說成 push 失敗，等待中 HEAD 不在遠端了就回 `idle`（原本永遠停在「等 CI」）；重開時已合併還沒上線不顯示「部署中」這條不修（理由見計畫單位 9）。vitest publishFlow 26 個、e2e 加 `publish-blocked`
- 2026-12-09 單位 10 `drop-node-photos`（分支 `feat/drop-node-photos`）：刪 `site/scripts/photos.mjs`、`npm run photos`、sharp、exifr；網站 README 日常流程改成用 app。1,000 張假資料 `astro build` 11.1 秒
- 2026-12-10 發布前把關（分支 `feat/publish-guard`）：網站 `npm run build` 先跑 `site/scripts/verify-photos.ts`，照片有 metadata、JSON 有不認得的欄位（例如 GPS）、圖和 JSON 對不上時建置失敗，Cloudflare 不部署。app 已經會移除 metadata，這是部署這一端的第二道關。實測：1,000 張 0.5 秒；用 `cwebp -metadata all` 做一張帶 GPS 的 WebP 放進去，`npm run build` 失敗；app 真的匯入的照片通過。`site/` 的測試 `npm test`（`node:test`，`npm run check` 會跑）
- 2026-12-10 單張照片頁版面跳動修好（分支 `feat/site-speed`）：圖還沒載入時 `<figure>` 量不到寬度，載入後撐開。改用 `--ratio` 先算好寬度。實測（1,000 張、慢速 4G 手機、各 3 次取中位數）：直幅照片 CLS 0.519 → 0；載入後的版面 3 種視窗×橫直幅 6 種情況和原本完全一樣。試過首頁／機身頁／文章第一張 `fetchpriority=high` 和減少 eager，LCP 沒有變好（機身頁反而 2.17 → 2.69 秒），沒有採用
- 2026-12-10 app 第一版完成，等 user 第一次真的發布
- 2026-12-10 `site/` 不寫註解（分支 `chore/site-comments`）：`.mjs` 改成 `.ts`（`astro.config.ts`、`rehype-photos.ts`、`cameras.ts`，型別取代 JSDoc），CSS 和 `[id].astro` 的說明搬到 `site/README.md` 或改成名稱。Home lint 跟著改：`no-comments` 也查 `.js`／`.mjs`／`.cjs`，CSS 註解掃整個 repo（原本只掃 `src/`），`design/` 除外。改前改後 `site/dist` 完全一樣
- 2026-12-10 照片 id 改成隨機 UUID v4（分支 `feat/photo-uuid`，計畫 `docs/plans/2026-12-10-uuid-and-960.md` 單位 1）：「已經匯入過」改成比對 JSON 的 `taken`、`file`（不分大小寫）、`make`、`model`，不算雜湊；取代沿用舊 id、保留 title／caption。中文檔名同一秒拍的兩張不再撞 id。匯入視窗改顯示檔名。網站不用改（`photo:<id>` 的 `[\w-]+` 接受 UUID）
- 2026-12-10 照片多一個 960 px（分支 `feat/photo-960`，計畫單位 2）：app 產 640／960／1280／2048；網站首頁和機身頁的格子 `srcset` 最大到 960（`site/src/lib/grid.ts`）。只加 960 沒用（3 倍手機照樣挑 1280），格子封頂才有效。實測（1,000 張、慢速 4G 手機、3 次中位數）：手機首頁 LCP 3.97 → 1.77 秒、機身頁 2.17 → 1.62 秒；桌機首頁下載 1.2 MB → 689 KB、機身頁 15.3 → 9.0 MB，LCP 不變；文章和單張照片頁不變。紀錄 `docs/measurements/2026-12-10-site-and-image-quality.md`
- 2026-12-10 第一次真的發布（PR #19，3 張照片）：app 推 `content` → bot 開 PR、auto-merge → push 那輪 CI 全過 → 合併 `e465dac` → `/version.txt` 是 `e465dac`，`/photos/` 有 3 張、標題正確，3 張 960.webp 都只有 `VP8 ` 區塊（沒有 EXIF／XMP／ICCP）。問題：Cloudflare 從 GitHub 觸發的部署從 12-09 21:10 起全部卡在 queued（12-10 早上取消 32 個，這次又卡 1 個），手動觸發才會建；`pull_request` 那輪測試因為 PR 是 `GITHUB_TOKEN` 開的要人核准，逾時變紅叉（不擋合併）。首頁 Sheet 只列文章，還沒寫文章所以是空的。同一個 PR 修：`test.yml` 的 `pull_request` 用 `paths-ignore` 跳過只動三個內容資料夾的 PR（Rust 測試確認和 `publish::CONTENT_PATHS` 一致）；單張照片頁直式照片在寬螢幕（≥ 900px）把標題和說明放右邊，原本要捲動才看得到
- 2026-12-10 Cloudflare 自動部署修好：原因是 Build watch paths 的 include 是空的 `[]`（預設 `["*"]`），GitHub 觸發的部署建出來卻永遠 queued。用 API 設成 `["*"]` 後，合併 #20 自動建置上線（`1e92709`）。`site/README.md`「部署」改正
- 2026-12-10 匯入視窗修三件＋dev 版變快（分支 `fix/import-ux`）：新照片顯示原圖 JPEG 內嵌的 EXIF 縮圖（指令 `import_thumbnail`，只讀 EXIF 那一段、照 Orientation 轉正，沒有就留空格；user 的 Lightroom 匯出檔都有）；處理中的照片顯示轉圈＋「處理中…」（後端拿到額度開始處理時多送 `Started` 事件），還沒輪到的顯示「等待中」，讀取資料夾時也有轉圈；新照片也能選「略過」。dev profile：依賴 `opt-level = 3`、自己的 crate `opt-level = 1`。實測 dev 版一張 24MP JPEG：原本 35 秒 → 只最佳化依賴 24 秒 → 兩個都開 0.9 秒；自己的 crate 改完重編 6–8 秒（和 opt 0 一樣）；第一次全部重編約 11 分鐘。tauri-template 同步（tauri-template #27）
- 2026-12-10 單張照片頁文字位置不再固定（分支 `feat/photo-layout`）：`site/src/lib/placement.ts` 用照片 id 的雜湊固定挑一種，橫幅「下方靠左／下方靠右／疊在圖上」、直幅「右欄／左欄／疊在圖上」；疊在圖上只在寬螢幕（≥ 900px），手機放圖下方。user 選「自動輪換」（不做每張手動選）
- 2026-12-10 文章編輯器 grill-me 定案：規格 `docs/specs/2026-12-10-post-editor-design.md`（「文章」模式、表單＋Markdown＋近似預覽、照片條、自動存且偵測外部修改、日期帶時區且網站照台灣時間顯示）
- 2026-12-10 文章編輯器實作計畫 `docs/plans/2026-12-10-post-editor.md`：5 個單位、一個單位一個 PR（1 `post-format` frontmatter／日期／網址＋網站時區、2 `posts-store` 後端（審查）、3 `posts-editor` 文章模式與自動存（審查）、4 `posts-preview` 預覽與照片條、5 `posts-links` 用在／發布前檢查（審查））。frontmatter 在前端用和 Astro 同一個 `yaml` 套件解析，後端只存原始文字＋SHA-256 版本偵測外部修改，預覽用和 Astro 同一組 remark 外掛
- 2026-12-10 文章編輯器單位 1 `post-format`（分支 `feat/post-format`）：`src/postFile.ts`（frontmatter 讀寫：固定順序、保留不認得的欄位、內文一個位元組都不動，1,000 次 property 測試）、`src/postDate.ts`（日期帶電腦時區 `2026-12-10T14:30+08:00`）、`src/postSlug.ts`（網址規則）；網站文章日期改照 `site.json` 的 `timeZone`（`Asia/Taipei`）顯示（`site/src/lib/dates.ts`，案例和 app 共用 `dates.cases.json`），範本和 README 改新日期格式和 UUID
- 2026-12-10 文章編輯器單位 2 `posts-store`（分支 `feat/posts-store`）：`src-tauri/src/posts.rs` 列出／建立／存／改名／刪除文章，原始文字進出；存檔帶上次的 SHA-256 版本，檔案在 app 外被改過回 `Conflict`（附檔案現在的內容）；暫存檔 `.tmp-<name>.part` 再 rename，`clean_leftovers` 收拾；已發布（`origin/main` 有檔）的文章不能改網址；寫入和照片共用同一把鎖。指令 `list_posts`／`create_post`／`save_post`／`rename_post`／`delete_post`／`site_info`。`mentions` 案例放 `src-tauri/tests/fixtures/mentions.json` 給前端共用。獨立審查 6 條發現全修（`.decisions/audit-posts-store.md`）：NFD 檔名（`café.md`）的已發布文章也鎖網址（比對前轉 NFC）；外面存成非 UTF-8 時回 `Unreadable`，不再給可以存回去的亂碼；一篇讀不了不會讓整個清單失敗；macOS 上只改大小寫（`Tokyo → tokyo`）可以改；網址最長 200 字元（前後端一致）；非 UTF-8 文章不再讓照片移除不了（main 就有的錯）。另外 `PostName` 擋 Windows 的 `:` 和 `CON` 等裝置名

- 2026-12-10 網站和 app 的圖示（分支 `feat/icon`）：深色底上大大的「00」（網站名稱 Roll 00），上下底片齒孔，右下角一個橘紅色小三角（底片邊緣格號旁的記號），顏色用網站的 `--bg`／`--fg`／`--fg-dim`／`--accent`。user 從 4 個方向（印樣紅圈、底片條、放大鏡、00）和 8 個「00」變化裡選的。網站 `favicon.svg`／`favicon.ico`／`apple-touch-icon.png`（Astro 預設 logo 換掉），app 圖示由 `design/icon.svg` 用 `pnpm tauri icon` 產生（只留 `src-tauri/icons/` 原本有的檔）
- 2026-12-10 文章編輯器單位 3 `posts-editor`（分支 `feat/posts-editor`）：工具列「文章」模式：左邊文章列表（新到舊、草稿標示、讀不了的檔案列出來）、上面表單（標題、日期時間、摘要、網址、草稿、封面、文末印樣）、下面 Markdown 文字框。停止輸入 0.5 秒自動存，新文章打第一個字才建檔（網址是今天，重複加 `-2`）；檔案在 app 外被改過時停下來讓 user 選「用檔案裡的版本／用 app 裡的版本」，不是 UTF-8 或被刪掉也停下來；回到前景重讀；改網址＝改檔名（已發布的鎖住）；刪除先確認。狀態機 `src/postSave.ts`（vitest），e2e `post-new`／`post-conflict`／`post-delete`／`post-slug`。獨立審查 4 條發現全修（`.decisions/audit-posts-editor.md`）：在格狀時外面改的文章回來點開不再是舊內容（回到前景一律重讀、點開時再讀一次）；CRLF 文章改一個字不再整段變 LF；改了又改回原樣時待發布數回到 0（新指令 `pending_changes`，只跑 `git status`）；網址和 `-2` 都被外面先建時用 `-3`。另外照 user 說的，非 UTF-8（Big5、UTF-16 等）的文章直接解開顯示、改了就存成 UTF-8（`encoding_rs`＋`chardetng`），照片移除也認得這種文章。e2e 加 `post-outside`

- 2026-12-10 user 看過「文章」模式截圖後改範圍：保留 Markdown 文字框，加工具列（Markdown 常用格式、四種固定顏色、連結、插入圖片），每篇文章選一種字型（思源宋體、霞鶩文楷、芫荽，從 Google Fonts 下載跟網站一起部署），**不做預覽**。計畫的單元改成 4 `posts-toolbar`、5 `posts-strip`（照片條）、6 `posts-links`
- 2026-12-11 新文章網址跟著日期（分支 `feat/post-date-slug`，user 要貼舊文章）：網址還是日期形狀（`2026-12-11`、`2026-12-11-2`）而且沒發布時，日期改到別天就換成那天（`postSlug.ts` 的 `followDate`，那天已有就加 `-2`）；還沒建檔直接用新網址，已建檔就改檔名。同一天只改時間、自己取的網址、已發布的都不換。vitest 312 → 322、e2e 加 `post-date-slug`（18 個流程）

- 2026-12-11 文章編輯器單元 4 `posts-toolbar`（分支 `feat/posts-toolbar`）：文字框上面的工具列（粗體、斜體、刪除線、行內程式碼、大／中標題、清單、編號、引言、分隔線、連結、四個色塊；選取再按一次拿掉；⌘B／⌘I／⌘K；⌘Z 可復原），純函式 `src/postToolbar.ts`。表單多「字型」（預設／思源宋體／霞鶩文楷／芫荽 → frontmatter `font:`，網站 enum 一致）。網站：`.ink-*` 四種顏色、`font-*` class、`@fontsource` 字型只在用到的文章頁載入、只輸出 woff2（537 個檔、約 20 MB，打開一篇下載 12–14 個切片）
- 2026-12-11 文章編輯器單元 5 `posts-strip`（分支 `feat/posts-strip`）：文字框下面的照片條（全部照片新到舊、橫向虛擬捲動、縮圖 640），點一張插入自成一段的 `![](photo:<id>)`（插在游標那一行之後，⌘Z 可復原）；每張「＋ 印樣」「封面」改表單欄位、走同一個自動存；「只看這篇用到的」（內文、`photos:`、`cover:`）；工具列「插入圖片」讓照片條提示點一張。純函式 `src/postInsert.ts`、`src/postUse.ts` 的 `photosOf`、`library.ts` 的 `visibleRange`。1,000 張切到文章模式到照片條出現 197 ms
- 2026-12-11 文章編輯器單元 6 `posts-links`（分支 `feat/posts-links`），PR #38）：照片編輯欄（格狀、單張）「用在：〈文章〉」可跳轉；發布前檢查（`src/postCheck.ts`）擋會讓網站建置失敗的文章（frontmatter／欄位型別、字型、日期、找不到的照片、本機圖片、建置不了的檔名和 `slug:`）和空標題，不認得的 `ink-` 和不標準但讀得了的日期只提醒；待發布裡的草稿提醒「GitHub 看得到、網站看不到」；commit 訊息分新增／更新／刪除文章。獨立審查 4 條全修（`.decisions/audit-posts-links.md`）：內文改用 mdast 解析（參考式圖片的各種寫法）、`posts/` 子資料夾的文章也檢查（`list_posts` 多回 `nested`）、日期改用固定規則（不靠 WebKit 的 `new Date`，它讀得了的字串 Node 不一定讀得了）、空檔名和 `slug: ../x`。52 個寫法跑真的 `astro build`，沒有 app 說可以、建置卻失敗的。user 看過日期分界：維持擋下，另做一鍵改日期
- 2026-12-11 發布視窗一鍵改日期（分支 `feat/post-date-fix`）：日期被擋下或提醒的文章，按「改成 2026-12-10T14:30+08:00」直接改成標準格式（`postCheck.ts` 的 `dateFix`），開著的那篇跟著重讀。貼舊文章時不用一篇一篇手改日期
- 2026-12-11 網址欄、沒照片的卡片（分支 `fix/slug-and-textcard`）：user 第一篇（2008 舊文）在網址欄打了新網址沒按「改網址」就發布，檔名沒變、發布後欄位還留著沒套用的字，看起來像改了。改成離開網址欄就套用、已發布時顯示真的網址（e2e `post-slug` 加兩段，各自在舊程式上紅）。網站首頁沒有照片的文章原本是一塊黑，改成印出摘要或內文開頭（`site/src/lib/excerpt.ts`），沒相機時日期後面不再多一個「·」
- 2026-12-11 網站卡片改成底片（分支 `fix/blank-cell`）：所有卡片（首頁、FRAMES、機身頁、文章文末印樣）的畫面上下加黑色片邊和一排淡色孔洞，格號和日期／相機印在下片邊（像底片的邊緣印字），標題在底片下面。沒有照片的文章是一格偏暖的片基色、正中間大號淡色兩碼格號（取代 #43 印內文開頭的版本）。user 看過預覽：選了片基底＋兩碼、全部卡片都有孔、字收進片邊、空框底色要和頁面分開
- 2026-12-11 文章表單的封面、文末印樣改成縮圖（分支 `feat/form-thumbs`）：原本只顯示 id 文字；改成小格縮圖，文末印樣橫排、← → 換順序，照片庫沒有的 id 顯示紅框「找不到」

- 2026-12-12 發版和自動更新（分支 `feat/release`，照 Kumiko）：`pnpm release` 改版號、PR、打 tag；推 tag 由 GitHub Actions 打 Mac universal `.dmg` 和 Windows `-setup.exe` 放上 Releases（正式版，不是預覽版）。app 開啟 5 秒後和每 6 小時讀 `releases/latest` 的 `latest.json`，有新版工具列顯示「新版 X」，按了看這一版的變更、更新並重新開啟（`src-tauri/src/app_update.rs`）。repo 維持 public（user 2026-12-12：不改 private），Releases 的 CI 不扣額度。說明見 README「發版」。e2e `update`、vitest `scripts/version.test.ts`、`release-config.test.ts`、`src/update.test.ts`
- 2026-12-12 輸入防呆（分支 `fix/date-input`，user 在 Windows 上回報）：WebView2 的日期欄年份能打 5–6 位數，`new Date` 讀不了，`0NaN-NaN-…` 被寫進檔案，表單又把認不得的日期設成唯讀，改不回來。改成日期欄打到一半讀不了的值不寫（`postDate.ts` 的 `fromLocalInput`）、年份限 4 位、清空不寫；認不得的日期可以直接改字並顯示紅字提示。另外：網址欄打字時大寫轉小寫、空白和 `_` 轉 `-`（`tidySlugInput`）；連結只接受 http(s)／mailto／tel／`/`／`#`，沒寫 `https://` 的網域自動補上，`javascript:` 等擋下（`linkTarget`）；「刪除文章…」「從網站移除…」改成紅框按鈕（user 說太不起眼）。認不得的日期改字時打完整（含時區）才寫，免得打到一半就換成日期選擇器（`typedDate`）。vitest 484 → 508、e2e 加 `post-guard`（一個字一個字打，Playwright 的 `type` 是整串填入，抓不到這種問題）
- 2026-12-16 HEIC＋ComfyUI grill-me 定案（規格 `docs/specs/2026-12-16-heic-comfyui-design.md`）：一份計畫兩個單元，先 HEIC 再 ComfyUI
- 2026-12-16 HEIC＋ComfyUI 實作計畫（分支 `docs/heic-comfyui-plan`）：`docs/plans/2026-12-16-heic-comfyui.md`。先實測：`sips` 轉出的 HEIC 保留 Apple EXIF 和 GPS、`kamadak-exif` 讀得懂 HEIC、方向要看 HEIF 的 `irot` 不看 EXIF（改掉 EXIF 方向 ImageIO 照樣轉）、ImageIO 和 libheif 逐像素平均差 0.12–0.24、vcpkg 的 libheif 預設帶 GPL 的 x265 要用 `libheif[core,libde265]`、ComfyUI 的 `prompt` 是 tEXt。兩個單元都標審查；Windows 建置是單元 1 第一步

- 2026-12-16 HEIC 單元 1 `heic` 實作完（分支 `feat/heic`，等審查）：Mac 用 ImageIO、Windows 用 libheif＋libde265（vcpkg 編成 DLL，`.github/actions/libheif`），解碼器自己轉正（看 `irot`），原始值＋ICC 走原本的 lcms2 轉 sRGB；iPhone 鏡頭縮成 `6.765mm f/1.78`；Live Photo `.MOV` 不支援。測試 HEIC 由 `cargo run --example make-heic`（sips）產生、提交進 repo，Mac 和 Windows 用同一組期望值都過。Windows 安裝檔帶 `heif.dll`、`libde265.dll`、`THIRD-PARTY-NOTICES.txt`（`release.yml` 用 7-Zip 檢查）。**從此在 Windows 上從原始碼編 app 要先裝 vcpkg 和 `libheif[core,libde265]`**（README「Windows 上從原始碼編譯」）。審查 6 條：主圖看 `pitm`、AVIF 不當 HEIC、有 alpha 的 HEIC 保留透明、vcpkg 快取 key 帶映像版本，4 條修了並補測試；`ispe` 壞檔不修、nclx 色差寫明兩邊不一樣（計畫「不一樣的地方 ### 1」）
- 2026-12-16 ComfyUI 單元 2 `renders` 實作完（分支 `feat/renders`，等審查）：`photo/render.rs` 從 PNG 的 `prompt` 文字區塊（tEXt／zTXt／iTXt，IDAT 前後都讀）沿連線找正向 prompt（SD、Flux、字串節點、合併、ControlNet 轉手），找不到就拒絕匯入並寫出節點名稱；JSON 多 `render: { tool, prompt }`，`make` 是 `ComfyUI`。網站 `/renders/`、`/renders/<id>/`（prompt 等寬字），Frames、Bodies、狀態列不含生成圖，文章裡的生成圖連到 `/renders/`；`photo-audit` 擋 `render` 多出的欄位。app 格狀／縮圖列／照片條右上角「GEN」（user 從三種小樣選的），資訊欄 `ComfyUI · 寬×高`、唯讀 prompt。e2e `render`

## 待辦
- app 文章編輯器也能改關於頁 `site/src/pages/about.md`（user 2026-12-10：先不做，不在發布的三個資料夾內、不能放照片）
- 照片超過 3,000 張前，把 `public/photos/` 搬到 Cloudflare R2（Pages 一次部署上限 20,000 檔、GitHub repo 建議 1–5 GB）。文章字型佔 537 個檔（2026-12-11），照片一張約 6 檔，3,000 張約 18,000＋537，門檻不用改
- CMYK JPEG 的內嵌描述檔被忽略，顏色偏掉（image crate 用簡單公式轉 RGB）；JPEG 壓縮（YCbCr）的 TIFF 讀不了。相機不會輸出這兩種，遇到再做（審查 `.decisions/audit-photo-process.md` 第 4、6 條）
