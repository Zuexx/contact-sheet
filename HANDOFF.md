# Contact Sheet 交接

## 下一個 session（2026-12-23，模型：opus）
- 目標：沒有排定的工作。紅筆圈兩個單元都合了（單元 2 見下面），等 user 在 app 設好瀏覽數金鑰、用一陣子再說要調什麼。
- 現況：單元 2 `reaction-app` 的 PR 合進 main 後，沒有開著的 worktree、PR 或分支。12-23 在 Mac 補完臨時電腦略過的步驟：main（單元 1）build、lint、clippy、vitest 545、Rust lib 294＋bridge 18、e2e 27 全過；單元 1 事後審查沒有要修的（`.decisions/audit-reaction-site.md`）；`npx wrangler@4 pages dev dist --d1 DB=local-db`（暫存 `site/` 複本、假金鑰）實測 API 全照預期。單元 2 Rust lib 306＋bridge 19、vitest 556、bindings 產生的和手寫的一樣、e2e 28、Mac curl 實測；排序選單改深色樣式，user 看過截圖。
- v0.1.6 已發（user 2026-12-23 要發；PR #92，tag 在 `4294250`；Releases 有 universal dmg、app.tar.gz、x64-setup.exe、簽章、`latest.json` 三種平台）。內容：紅筆圈單元 2（#89），加上 #91 parse5 8.1.1（第一次發版時 pnpm audit 擋下 GHSA-wp8c-jm64-5g84，#90 release PR 關掉重發）。macOS 打包因 runner 排不到被取消一次，重跑才補上 Mac 檔。
- `site/` 的 npm audit（user 2026-12-24 要處理，分支 `fix/site-audit`）：5 條都是 astro → svgo → css-select → css-what／domutils。svgo 最新版 4.1.0 還鎖舊版，用 `site/package.json` 的 `overrides` 強制 css-select 7、css-what 8.1、domutils 4.1.2。我們的建置沒用到 svgo（只有 SVG 當元件匯入才會），建置結果和 main 逐檔一樣；svgo 換依賴後照樣能跑（inline styles 實測）。`audit.yml` 加 `site-audit`（`site/` 跑 `npm audit`）。**svgo 出新版、改用新的 css-select 後，把 `overrides` 拿掉**（`npm ls css-select` 看 svgo 自己要的版本）。
- 等 user：app 設定 → 瀏覽數金鑰，貼上 Cloudflare 現在的 `STATS_KEY`；或按「產生金鑰」，到 Cloudflare 把 `STATS_KEY` 換成新的、重新部署一次。Cloudflare 第 4 步 Fail open 有沒有設還沒確認。
- agent 決定、user 沒逐項確認：見下面 12-20 那段「agent 決定」和計畫「實作完和上面寫的不一樣的地方 ### 2」。
- 注意：worktree 用 main 的 `CARGO_TARGET_DIR` 時 bridge 編在 main 的 target，e2e 要先 symlink 到 worktree 的 `src-tauri/target/debug/bridge`（清 worktree 前刪）。main 的 `site/node_modules` 是舊的（少字型套件），網站建置在暫存複本裡 `npm ci`。app 的 CSP 不允許 `data:` 圖片（CSS 裡也不行）。
- CI 的 macOS（2026-12-24，ci/macos-test-intel）：測試跑 `macos-26-intel`（Apple 晶片 `macos-latest` 12-22～24 約一半排不到 runner，每次被取消 user 就收到 PR failed 通知）。必過是把關 job `macos`：看 `test (macos-26-intel)`，通過就過；排不到（一步都沒跑）也過但留警告；失敗就擋。release 打包還是 `macos-latest`，被取消就 `gh run rerun --failed`。**2027 秋** GitHub 停掉 Intel macOS runner：改回 `macos-latest`（把關裡的 job 名稱一起改）。

## 2026-12-21 回原本電腦要補的步驟（已由 12-23 補完）
- 目標：(1) 把臨時電腦上沒跑的步驟補完（單元 1、單元 2 都有）；(2) 單元 1 的**事後審查**；(3) 單元 2 `reaction-app` 截圖給 user 看觀感、開 PR、合併。
- 現況：
  - **單元 1 `reaction-site` 已合併**（PR #87，merge `9a993ef`），Cloudflare 已部署。2026-12-21 線上驗證（`curl`，照片 `0743aff7-…`）：`GET /api/photos/<id>/` → `{"circles":0}`；`POST …/circle/` → `{"circles":1}`、`GET` 也是 1；`DELETE …/circle/` → `{"circles":0}`（淨 0，D1 裡這張的被圈數還是 0）；`/api/stats/` 不帶金鑰 → `401 unauthorized`；假 id → `404 not-found`；`PUT` → `405`；首頁、單張頁 200，單張頁有 `circle-mark` 按鈕。所以 D1 綁定 `DB`、`STATS_KEY` 都讀得到。帶金鑰的 `/api/stats/` 沒驗（agent 沒有金鑰，也不該有）。
  - **單元 2 `reaction-app`**：分支 `feat/reaction-app`（從 `9a993ef` 長出來）。Rust 初稿、bindings（手寫）、前端、e2e `stats` 流程、計畫「實作完和上面寫的不一樣的地方 ### 2」都寫了；**沒截圖、沒開正式 PR**。這台能跑的：`pnpm build`、`pnpm lint`、vitest（556 個，2 個是這台語系的既有失敗）。
- **先合併、後審查只有這一次**（user 2026-12-21：「只有這次因為臨時環境才走先合併後審查」）。之後的單元照原本的規則：標「審查」的先審查、修完才合併。
- 臨時電腦沒跑、要補：
  1. 單元 1（main 上）：`pnpm e2e:browser`、`pnpm test:rust`、`pnpm lint:rust`（PR #87 的 CI 都過了，這裡是確認本機）；根目錄 vitest 在臨時電腦 `series.test.ts` 主題名稱排序 2 個失敗（語系）、`postFile.test.ts` property 測試偶爾超時，確認原本電腦沒有；再試一次 `npx wrangler@4 pages dev`（還是被擋就略過）。
  2. 單元 2（`feat/reaction-app`）：`pnpm test:rust`（新測試：settings 5、stats 7、bridge 1）、`pnpm lint:rust`、`pnpm bindings`（`bindings.ts` 是照 specta 格式手寫的，產生的不一樣就以產生的為準）、`pnpm e2e:browser`（新流程 `stats`）；計畫第一步的 **Mac** curl 實測（`-K -`＋stdin header、`-w '\n%{http_code}'` 分得出 401／503；用本機 node 小伺服器，不送真的金鑰）。
  3. pre-commit hook（`pnpm check` 含 clippy）在臨時電腦過不了，那邊的 commit 都是 user 同意後用 `--no-verify`。回原本電腦後的 commit 讓 hook 正常跑。
- 下一步：`git fetch` → 開 worktree 接 `feat/reaction-app`（照 12-20 那段「注意」的 junction／vcpkg 做法）→ 補上面 2 → 有問題就修、補進計畫「### 2」→ e2e `stats` 的截圖（`e2e/out-browser/stats/`：編輯欄的次數、最多圈、讀不到次數、設定的瀏覽數金鑰）給 user 看，**等 user 看過觀感再開 PR** → CI 全過 → 合併。單元 1 的事後審查另開：`/next-session --repo contact-sheet --task review --name "紅筆圈 單元1 審查"`，範圍是 main 上的 `site/src/lib/stats.ts`、`site/functions/`、`SingleFrame.astro` 的 script，報告 `contact-sheet/.decisions/audit-reaction-site.md`，發現的問題另開 PR 修。補 1 可以在審查 session 一起做。
- 單元 2 上線要 user 做的：app 設定 → 瀏覽數金鑰，貼上現在 Cloudflare 的 `STATS_KEY`（user 自己保存的那把）；或在 app 按「產生金鑰」，再到 Cloudflare 把 `STATS_KEY` 換成新的、重新部署一次。
- Cloudflare：user 2026-12-21 做完 `site/README.md`「紅筆圈和瀏覽數」第 1–3 步（D1、Production 綁定 Variable name `DB`、Secret `STATS_KEY` 是 user 自己產生的 43 字亂數，agent 沒看過、不在任何地方）。第 4 步 Fail open 有沒有設沒確認。
- 注意：臨時電腦上沒開審查（auto mode 不能開子代理）；臨時電腦的 scratchpad clone 會被清掉，以 GitHub 上的分支為準；其他沿用下面 12-20 那段的「已定案」「agent 決定」「注意」。

## 2026-12-20 單元 1 開工前的交接（已由 12-21 那段接手）
- 目標：實作「照片的紅筆圈和瀏覽數」單元 1 `reaction-site`（網站單張頁格號變紅筆圈按鈕、`site/functions/` Pages Functions、D1 表、`photo-ids.json`、`_routes.json`、user 手動步驟寫進 `site/README.md`）。計畫標「審查」：做完 commit、**不開 PR**，交給獨立審查 session。
- 現況：計畫 PR（`docs/reaction-plan`）合進 main 後開這個 session。沒有開著的 worktree、PR 或分支。上次本機 vitest 541。Cloudflare 上還沒有 D1、`DB` 綁定、`STATS_KEY`（user 在單元 1 合併後自己建）。
- 下一步：讀計畫 `contact-sheet/docs/plans/2026-12-20-reaction.md`（已查過的前提、做法比較、資料形狀／API／網站、「### 1. `reaction-site`」、user 手動步驟、agent 決定）、規格 `contact-sheet/docs/specs/2026-12-20-reaction-design.md`、小樣 `contact-sheet/design/reaction.html` → 開 worktree `contact-sheet/.claude/worktrees/reaction-site`（分支 `feat/reaction-site`），`pnpm install --frozen-lockfile`、`cd site && npm ci` → 第一步試 `npx wrangler@4 pages dev`（不登入；被擋或要登入就略過，寫進計畫「不一樣的地方 ### 1」）→ 先寫會紅的 `node:test`（`stats.test.ts` 用 `node:sqlite` 當假 D1、`reaction.test.ts`）→ 實作 → `cd site && npm run check`、網站實測（暫存 `site/` 複本建置、和 main 建置比對）、`pnpm build && pnpm test && pnpm lint`、`pnpm e2e:browser` → 計畫補「實作完和上面寫的不一樣的地方 ### 1」、PLAN.md「目前進度」加一行 → commit（`git commit -F <檔>`，`run_in_background`）→ `/next-session --repo contact-sheet --task review --name "紅筆圈 單元1 審查"`（報告寫 `contact-sheet/.decisions/audit-reaction-site.md`）。
- 已定案（user 2026-12-20，不要再問）：規格全部。要點：只有一種正面記號（小樣 A 紅筆圈格號，不用愛心／讚）；被圈次數公開，0 時只顯示格號；再點一次拿掉；同一個瀏覽器每張一次（`localStorage`，不嚴格）；只在單張頁能圈，格狀卡片不顯示數字；相機照片和生成圖都有；瀏覽＝打開單張頁，同瀏覽器同張一天一次，不算格狀捲動、不算明顯的 bot，不存 IP；瀏覽數只在 app（帶金鑰）看；Cloudflare Pages Functions＋D1 免費方案；**D1、綁定、`STATS_KEY` 由 user 自己在 dashboard 建**。
- agent 決定、user 沒逐項確認（收尾時列給 user）：規格的（D1 不用 KV、`localStorage` 不用 cookie、一天用台灣時間、門檻 20、移除照片的資料在 app 讀次數時刪）；計畫「和規格不一樣、agent 決定的地方」全部（Function 自己建表、公開 GET 只回被圈數、bot 判斷方式、沒 JS 時 `disabled` 按鈕、金鑰只在產生時給畫面一次、排序不存檔、讀取時機、清單外的列下一次讀才刪）。
- 注意：
  - 不要 `wrangler login`（權限太大）、不要自己建 D1 或設 secret、不要碰 Cloudflare dashboard。上個 session 在 scratchpad `npm i -D wrangler` 被 auto mode 擋下；再試一次不行就停，不要繞路。wrangler 不加進 `site/package.json`。
  - 金鑰絕對不能進 repo（repo 是 public）或網站輸出；`.dev.vars`、`site/.wrangler/` 加進 `.gitignore`。
  - `site/tsconfig.json` 是 `include: ["**/*"]`，`site/functions/` 會被 `astro check` 檢查：用 `stats.ts` 自己宣告的最小介面，不裝 `@cloudflare/workers-types`。
  - 網站測試資料在暫存 `site/` 複本做，不要在 repo 的 `site/src/data/photos/` 放測試資料。`site/` 用 npm。
  - 這台是 Windows：cargo 要 `VCPKG_ROOT=C:/vcpkg VCPKGRS_DYNAMIC=1 CARGO_TARGET_DIR=D:/Labs/ai-projects/contact-sheet/src-tauri/target`、`PATH` 加 `/c/vcpkg/installed/x64-windows/bin`。e2e 在 worktree 要先把 `src-tauri/target` 做成指到 main `src-tauri/target` 的 junction，用完 `(Get-Item <worktree>\src-tauri\target).Delete()`。回 main 編前先 `cargo clean -p contact-sheet --manifest-path src-tauri/Cargo.toml`（LNK1327）。
  - 清 worktree：PowerShell 先 `Get-ChildItem -LiteralPath "\\?\<worktree>" -Recurse -Force -Attributes ReparsePoint | % { $_.Delete() }`，確認剩 0，再另一條指令 `Remove-Item -LiteralPath "\\?\<worktree 完整路徑>" -Recurse -Force`（字面路徑），`git worktree prune`。
  - 不要跑 `tsc -b`。不要推 `content`。發版一定先問 user。Home 根目錄的 `cm.txt`、`pr.txt` 不要動。

## 2026-12-20 寫紅筆圈計畫時的紀錄（計畫 PR `docs/reaction-plan`）
- 結果：計畫 `docs/plans/2026-12-20-reaction.md` 兩個單元（1 `reaction-site` 審查、2 `reaction-app`）＋user 手動步驟。查 Cloudflare 文件：`functions/` 放 Pages 專案根目錄（`site/functions/`）、Git 部署自動帶上；靜態請求不算 Functions 額度（自己放 `_routes.json` 只讓 `/api/*` 叫 Function）；secret 設完要重新部署；`batch()` 是一個交易。讀程式查到 `choose_repo` 會把整個設定蓋掉（加金鑰要改成保留欄位）、`progress.rs` 的 `curl -f` 分不出 401／503、金鑰不能放 argv（用 `curl -K -`）。本機 `wrangler pages dev` 沒驗到（安裝被 auto mode 擋），改由 `node:sqlite` 假 D1 測＋合併後線上驗。下面是這個 session 開始時拿到的交接的重點：目標是照規格寫計畫、不寫程式；注意不要 `wrangler login`、不碰 dashboard、金鑰不進 repo。

## 2026-12-20 單張頁 prompt 樣式、紅筆圈規格、v0.1.5 時的紀錄（已合：#82、#83、#84）
- 結果：單張頁 prompt 捲動進度線＋複製鍵（#82，user 選小樣 C；剪貼簿實際內容沒驗到，請 user 貼一次確認）；紅筆圈和瀏覽數 grill-me 定案、規格（#83）；v0.1.5 發版（#84，只有 #81 的 app 改動）。
- `post-conflict` e2e 在這台 Windows 上不穩：2026-12-26 查到並修好（`fix/post-conflict-e2e`）。點開文章後的重讀如果在流程打字之前回來，app 已經換成外面的版本，本來就不算衝突；流程改成先存一次再從外面改檔。同時修掉 app 換內容後、畫面更新前打字會存進舊內容的 bug（`usePostEditor`）。

## 2026-12-19 主題單元 3 `series-ui` 實作時的紀錄（已合：#78；v0.1.4：#79）
- 結果：做完、截圖 user 看過，合併 `10d6478`；之後發 v0.1.4。細節見計畫「### 3」和 PLAN.md。user 問「改主題網址當掉後重試說網址已被使用、多一個刪不掉的空主題怎麼辦」，選 A（記事檔＋開 repo 時做完），在 `fix/series-rename-resume` 做（計畫「### 2」最後一條）。下面是這個 session 開始時拿到的交接的重點。
- 目標：實作「生成圖依主題分組」單元 3 `series-ui`（app 生成圖編輯欄的主題選單／新主題／改名／設封面、匯入視窗整批套用主題、commit 訊息「更新主題」），截圖給 user 看觀感，合進 main。這個單元不審查。
- 現況：main `b069c78`（PR #77 單元 2 `series-store`＋修審查已合，CI 全過）。沒有開著的 worktree、PR 或分支。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交；開 worktree 後把 HANDOFF 複製進去一起提交，main 再 `git checkout HANDOFF.md`。上次本機（PR #77）：vitest 518、cargo lib 285（1 ignored 是 `--release`）、bridge 18；build、lint、clippy 過；`pnpm e2e:browser` 26 個流程 25 個過，`post-conflict` 在這台 Windows 上一直失敗（換回修之前的後端也一樣，CI 的 e2e-app 過；截圖顯示外面寫的檔被 app 版本蓋掉、狀態「已存」，像是點開文章後的重讀和外面寫檔有競爭），不是單元 2 造成的。
- 下一步：讀計畫 `contact-sheet/docs/plans/2026-12-19-render-series.md`「資料形狀／前端」、「### 3. `series-ui`」、「實作完和上面寫的不一樣的地方 ### 2」（後端實際介面），規格 `contact-sheet/docs/specs/2026-12-19-render-series-design.md`，小樣 `contact-sheet/design/series.html`（user 選 A 下拉選單）；程式 `src/ipc/bindings.ts`（`Library.series`／`series_error`／`published_series`、`createSeries`／`renameSeries`／`setSeriesCover`／`setSeries`、`runImport(…, series)`、`ImportCandidate.render`）、`src/components/EditPanel.tsx`、`FocusPicker.tsx`（存檔寫法照它）、`ImportDialog.tsx`、`src/hooks/useImport.ts`、`useLibrary.ts`、`src/commitMessage.ts`、`src/postSlug.ts`（`tidySlugInput`）→ 開 worktree `contact-sheet/.claude/worktrees/series-ui`（分支 `feat/series-ui`）→ 先寫會紅的 vitest（`series.test.ts`、`commitMessage.test.ts`）→ 實作 → e2e 新流程 `series`（截圖）→ `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust`、`pnpm e2e:browser` 全過 → 截圖給 user（等 user 看過觀感再開 PR）→ 計畫補「### 3」、PLAN.md「目前進度」加一行 → commit（`git commit -F <檔>`，`run_in_background`）→ PR（`gh pr create --body-file`，附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree。
- 單元 3 要另外處理的：`Library.series_error`（`series.json` 讀不了時有值、`series` 是空的）要在介面上顯示（例如編輯欄主題選單位置寫出錯誤、停用主題操作），寫進計畫「### 3」。
- 已定案（user 2026-12-19，不要再問）：規格全部。要點：一張生成圖最多一個主題；沒主題＝Unknown（代號 `unknown` 保留）；封面預設最新、可手動設（再按一次取消）；只有生成圖有主題；網址 `a-z0-9-` 不自動產生、發布後鎖、名稱隨時可改；匯入視窗整批套用；空主題隱藏但保留；不做刪除主題、格狀多選、瀑布流。小樣 A 下拉選單。
- agent 決定、user 沒逐項確認（收尾時列給 user）：計畫「和規格不一樣、agent 決定的地方」；「實作完和上面寫的不一樣的地方」### 1、### 2（含修審查：發現 4 改代號當掉後重試回 `Taken` 不修）；這個單元自己的決定。
- 注意：
  - 這台是 Windows：cargo 要 `VCPKG_ROOT=C:/vcpkg VCPKGRS_DYNAMIC=1 CARGO_TARGET_DIR=D:/Labs/ai-projects/contact-sheet/src-tauri/target`，`PATH` 加 `/c/vcpkg/installed/x64-windows/bin`。這個單元不動 Rust 的話 main target 裡的 bridge 就是最新的（PR #77 程式編的）。e2e 在 worktree 要先把 `src-tauri/target` 做成指到 main `src-tauri/target` 的 junction（PowerShell `New-Item -ItemType Junction`），用完 `(Get-Item <worktree>\src-tauri\target).Delete()`。只跑一個 e2e：`pnpm exec vite build --logLevel warn` 後 `node e2e/run-browser.ts --no-build <名字>`。
  - 清 worktree：`git worktree remove` 會因為路徑太長失敗，而 `node_modules` 裡有 junction 指到 main 的 `node_modules`。做法：先用 PowerShell `Get-ChildItem -LiteralPath "\\?\<worktree>" -Recurse -Force -Attributes ReparsePoint | ForEach-Object { $_.Delete() }` 拆掉所有連結，確認剩 0 個，再 `Remove-Item -LiteralPath "\\?\<worktree>" -Recurse -Force`、`git worktree prune`。不要直接遞迴刪。
  - 截圖用 e2e 流程的 `shot()`（輸出 `e2e/out-browser/<flow>/`）。e2e 的 `s.type` 是整個換掉（fill）；React 受控的 input／select 設值要用 prototype setter＋`input`／`change` 事件。
  - 不要跑 `tsc -b`。元件裡不能寫 effect。介面文字 `tr("中文")`，英文放 `src/locales/en.ts`。`e2e/run.ts` 不要改。不要推 `content`。repo 是 public。`cargo fmt --check` 本來就不過。本機沒裝 `cargo deny`（CI 會跑）。

## 2026-12-19 主題單元 2 `series-store` 修審查時的紀錄
- 結果：發現 1–3 修了，每條先寫會紅的測試（series 3 條＋1 條確認同主題保留封面、bridge 1 條，舊程式 `list_photos` 500）；4 不修，理由寫在計畫「### 2」。`Library` 多 `series_error`（單元 3 要顯示它）。下面是這個 session 開始時拿到的交接。
- 目標：修「生成圖依主題分組」單元 2 `series-store` 的審查發現，合進 main。報告 `contact-sheet/.decisions/audit-series-store.md`（gitignored，只在這台電腦）。照 Home `.claude/skills/pstack/SKILL.md`「新的實作 session 收到報告後」逐條判斷：成立的先寫會紅的測試再修；不修的寫明理由進計畫 `contact-sheet/docs/plans/2026-12-19-render-series.md`「實作完和上面寫的不一樣的地方 ### 2」。
- 現況：worktree `contact-sheet/.claude/worktrees/series-store`，分支 `feat/series-store`（沒 push、沒開 PR），實作 `9b11194`＋交接 `89c897b`，從 main `b5786b7` 長出來。審查沒改程式，worktree 沒有沒提交的改動（暫時的探測測試已刪）。上次本機：vitest 518、cargo lib 281（1 ignored 是 `--release`）、bridge 17；build、lint、clippy 過；`pnpm e2e:browser` 26 個流程過（`post-conflict` 偶爾不穩，既有問題）。main 工作目錄的這份 `contact-sheet/HANDOFF.md` 是新版、沒提交：複製進 worktree 一起提交，main 再 `git checkout HANDOFF.md`。
- 四條發現（細節、重現在報告）：
  1. （低）名稱只有 U+FEFF：Rust `str::trim` 不去 U+FEFF，`create`／`rename` 回 Ok；網站 `photo-audit.ts` 用 JS `trim()` → `bom has an empty name`，建置失敗。方向：`shown_name` 和 JS `trim()` 對齊（White_Space＋U+FEFF）。測試寫在 `series_tests.rs`。
  2. （中低）`series.json` 壞掉（合併衝突標記、BOM、多逗號）時 `list_photos` 整個回 500，訊息是「照片 JSON 格式不對」（`StoreError::Json` 固定說照片）。方向：訊息分開寫 series.json；考慮 series 讀不了時照片清單照樣回（像 `unreadable`）。bridge 測試寫在 `src-tauri/tests/bridge.rs`。
  3. （低）Replace 匯入指定別的主題時，舊主題封面沒拿掉（`assign` 會 `drop_cover`，`commit_photo_with` 不會）。網站退回最新一張不會壞；之後照片指回舊主題時舊封面悄悄回來。方向：`commit_photo_with` 換主題時也 `drop_cover`（已有 guard）。
  4. （低，判斷題）改代號當掉後重試回 `Taken`，多出來的空主題永遠留著（不做刪除主題），選單裡有兩個同名主題；照片迴圈中途當掉時剩下的照片只能一張張 `assign`。方向：新代號已存在且名稱、封面和舊的一樣時當成續做；或寫進計畫接受。這條是改「agent 決定」，修或不修都要列給 user。
- 下一步：讀報告 → 逐條判斷 → 先寫會紅的測試 → 修 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust`、`pnpm e2e:browser` 全過（`pnpm deny` 本機沒裝，沒改依賴就略過，CI 會跑）→ 計畫「### 2」補修審查、PLAN.md「目前進度」加單元 2 一行（附審查結果）→ commit（`git commit -F <檔>`，`run_in_background`）→ merge main → push → PR（`gh pr create --body-file`，附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree → `/next-session --repo contact-sheet --task impl --name "主題 單元3 實作"`。
- 已定案（user 2026-12-19，不要再問）：規格全部。要點：一張生成圖最多一個主題；沒主題＝Unknown（`/series/unknown/`，永遠最後，代號 `unknown` 保留）；`series.json` `{slug,name,cover?}`＋照片 JSON 選填 `series`；封面預設最新、可手動設（再按一次取消）；只有生成圖有主題；網址 `a-z0-9-` 不自動產生、發布後鎖、名稱隨時可改；匯入視窗整批套用；空主題隱藏但保留；不做刪除主題、格狀多選、瀑布流。
- agent 決定、user 沒逐項確認（收尾時列給 user）：計畫「和規格不一樣、agent 決定的地方」全部；「實作完和上面寫的不一樣的地方」### 1 和 ### 2 全部（### 2：`rename` 不另傳 `root`、新代號插在舊代號下一格、當掉後重試回 `Taken`（發現 4）、`commit_photo` 鎖裡查代號＋`NoSeries`、`run` 回 `Result`、相機照片的 `series` 忽略、`identify_kind`、照原檔換行寫、`published` 失敗一律當空、`PhotoId::checked` pub(crate)）；修審查時的決定。
- 注意：
  - 這台是 Windows：cargo 要 `VCPKG_ROOT=C:/vcpkg VCPKGRS_DYNAMIC=1 CARGO_TARGET_DIR=D:/Labs/ai-projects/contact-sheet/src-tauri/target`，`PATH` 加 `/c/vcpkg/installed/x64-windows/bin`（不然 bridge exit 3221225781＝找不到 `heif.dll`）。改了 Rust 要重編 bridge：`cargo build --manifest-path src-tauri/Cargo.toml --features bridge`。e2e 在 worktree 要先把 `src-tauri/target` 做成指到 main `src-tauri/target` 的 junction（PowerShell `New-Item -ItemType Junction`），用完 `(Get-Item <worktree>\src-tauri\target).Delete()`（不要遞迴刪）。只跑一個 e2e：`pnpm exec vite build --logLevel warn` 後 `node e2e/run-browser.ts --no-build <名字>`。
  - 在 Windows 用 node 直接跑 `.ts` 的絕對路徑 import 要寫 `file:///D:/...`。
  - 網站測試資料在暫存 `site/` 複本做，不要在 repo 的 `site/src/data/photos/` 放測試資料。`site/` 用 npm。不要推 `content`。repo 是 public。不要跑 `tsc -b`。`e2e/run.ts` 不要改。`cargo fmt --check` 本來就不過。
  - main 還有兩個 user 的照片 JSON 沒提交（`2cd87921-…`、`c0bbd797-…`），不要動。

## 2026-12-19 主題單元 2 `series-store` 審查時的紀錄（4 條發現，見 `.decisions/audit-series-store.md`）
- 結果：暫時探測測試跑分支真的 `rename`／`assign`／`commit_photo`／`series::read`，把 main 的 36 個真照片 JSON 複製到 tempdir 改代號，逐位元組比對（25 個只差 series 那行、其他不變、CRLF 保留），暫時 bridge 測試證明 `list_photos` 500；node 跑 `auditPhotos` 證明 U+FEFF 名稱建置失敗。當掉的中間狀態、鎖重入、`git show` 參數、`published`、匯入中途改名、輸入邊界都沒問題（捨棄的懷疑寫在報告）。下面是這個 session 開始時拿到的交接的重點：目標是獨立審查 `feat/series-store`，只報不改；審查重點是當掉狀態、照片 JSON 位元組、鎖重入、`git show`、`published`、同時跑、輸入邊界。

## 2026-12-19 主題單元 2 `series-store` 實作時的紀錄（已 commit：`feat/series-store` `9b11194`，交給審查）
- 結果：做完、本機全過（數字見上面），和計畫不一樣的地方寫在計畫「### 2」。下面是這個 session 開始時拿到的交接的重點：目標是實作單元 2，commit 不開 PR，交審查；注意 Replace 保留 `series` 單元 1 已做、照片 JSON 很多是 CRLF。

## 2026-12-19 主題單元 1 `series-site` 實作時的紀錄（已合：#76）
- 結果：網站主題頁、`series.json`、25 張標 `taiwan`、`PhotoRecord.series`、發布範圍認單一檔案，本機和 CI 全過，合併 `b5786b7`。和計畫不一樣的地方寫在計畫「### 1」。踩到：worktree 跑 e2e 要 junction＋vcpkg PATH（見上面「注意」）；本機沒有 cargo-deny。下面是這個 session 開始時拿到的交接的重點：目標是單元 1 開 PR 合進 main（不審查）。

## 2026-12-19 寫主題分組計畫時的紀錄（規格 #74、計畫 PR）
- 結果：規格 PR #74 合併；計畫 `docs/plans/2026-12-19-render-series.md` 三個單元（1 `series-site`、2 `series-store` 審查、3 `series-ui`）。讀程式時查到：`is_content`、`scripts/changes.ts`、pre-commit 都只認資料夾，`series.json` 要加完全相同的比對；`PhotoRecord` 沒有 `series` 欄位時 app 改標題會弄丟它，所以欄位提前到單元 1。下面是這個 session 開始時拿到的交接的重點：目標是 push 規格 PR、合併，再寫計畫。

## 2026-12-17 發版 v0.1.1 和 lint 修正（保留背景，已完成）
- Qwen 文字編碼節點 `TextEncodeQwenImage21`（讀 `prompt`，不讀 `negative_prompt`）#57；user 的 4K 圖用 app 發布 #59；`pnpm release patch` 出 v0.1.1（#60）。Mac 打包兩次因 runner 排不到被取消，第三次成功。
- 出版本時 main 上的 pre-commit 掃到 gitignore 掉的 `.decisions/audit-photo-process-js/gen.mjs` 而失敗（當時暫時把 `.decisions/` 移出去才 commit）。根本修正：Home niwa#29 在 `lint/niwa/config.ts` 全域 ignores 加 `.decisions/**`，同步到 tauri-template #28、kumiko #51、contact-sheet #61。現在 main 上 `eslint .` 會略過 `.decisions/`。
- 另外把 contact-sheet `b5c437c` 的 30 秒子程序測試上限帶回 tauri-template（#29）。

## 2026-12-16 ComfyUI 單元 2 `renders` 修審查時的紀錄（PR #56）
- 結果：審查 1–3 修了（prompt 區塊 16 MiB、組出的 prompt 64 KiB、自己掃 PNG 區塊），每條先寫會紅的測試；4 不修（等 user 真圖）。審查的 probe 重跑：壓縮炸彈 13 ms／22 MB 拒絕、翻倍 4 ms 拒絕、壞 CRC／超大 workflow 照樣是生成圖、截斷的拒絕。細節見計畫「不一樣的地方 ### 2」。下面是這個 session 開始時拿到的交接。
- 目標：修 HEIC＋ComfyUI 單元 2 `renders` 的審查發現，PR #56 合進 main。報告 `contact-sheet/.decisions/audit-renders.md`（gitignored）。照 Home pstack「新的實作 session 收到報告後」逐條判斷：成立的先寫會紅的測試再修；不修的寫明理由進計畫「不一樣的地方 ### 2」。
- 現況：worktree `contact-sheet/.claude/worktrees/renders`（分支 `feat/renders`，已 push，PR #56 開著、CI 全過），實作 `9551962`＋交接 `d4144ef`。審查沒改程式，worktree 沒有沒提交的改動（暫時的 probe 已刪）。`src-tauri/target/debug/bridge` 是指到 `contact-sheet/src-tauri/target/debug/bridge` 的 symlink（那個 bridge 是用這個分支編的；改了 Rust 要重編；清 worktree 前刪 symlink）。上次本機：vitest 511、cargo lib 239（1 ignored 是 `--release`）、bridge 16；build、lint、clippy、deny 過；`pnpm e2e:browser` 25 個流程過；`site/` `npm run check`（node:test 34）過。main 工作目錄的這份 `contact-sheet/HANDOFF.md` 是新版、沒提交：複製進 worktree 一起提交，main 再 `git checkout HANDOFF.md`。
- 四條發現（細節、重現在報告；probe 和產生測試圖的 Python 在 `contact-sheet/.decisions/audit-renders-probe/`）：
  1. （高）zTXt／iTXt 的 prompt 用 `get_text()` 解壓沒有上限（png 0.18.1 用 `fdeflate::decompress_to_vec`）：1 MB 的 PNG 在 `identify` 就吃 1.47 GB、7 秒。方向：`decompress_text_with_limit(上限)` 再 `get_text()`，超過回錯誤。
  2. （高）`Walk` 只數節點不數字串長度：10 層 `ConditioningCombine` 兩邊接同一個節點＋1 MiB 文字 → Ok，prompt 1,073,743,870 bytes（17 秒、1.7 GB）。`StringConcatenate` 三個輸入接同一個是 3 倍。方向：限制組出的字串總長度，或同一個節點第二次出現就拒絕。上限要定（正常 prompt 頂多幾 KB）。
  3. （中，改了計畫的決定，要列給 user）`from_png` 讀不了 → 當一般照片，但 image crate 比 `png::Decoder` 寬鬆，結果生成圖進 Frames：prompt 區塊 CRC 錯（IDAT 前或後）、IDAT 後截斷、**prompt 完好但後面 70 MB 的 `workflow` 讓 `read_info()` 超過 64 MB 上限整個丟掉**。方向：png 讀到錯誤時再用不檢查 CRC 的簡單掃描找 `prompt` 區塊，有就照常解析，解析失敗就拒絕。
  4. （低，不修）`CLIPTextEncodeSDXL` 等核心文字編碼節點不認得 → 依規格拒絕。等 user 的真圖再加。
- 下一步：讀報告 → 逐條判斷 → 1、2 先寫會紅的 Rust 測試（`render_tests.rs`，用小一點的倍數，斷言回錯誤）→ 3 決定後寫測試（`crc-before`、`huge-workflow` 兩種）→ 修 → 用 probe 重跑確認（用法在報告「重現」；只跑 `small.py` 產生的 1 GB 版，`make.py` 的 4 GB 版不要跑）→ `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser`、`site/` `npm run check` 全過 → 計畫 `contact-sheet/docs/plans/2026-12-16-heic-comfyui.md`「不一樣的地方 ### 2」補修審查、PLAN.md 加單元 2 一行（附審查結果）→ commit（`git commit -F <檔>`，`run_in_background`）→ push → CI 全過 → `gh pr merge 56 --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree（先刪 bridge symlink）→ 收尾把「給 user 的」列給 user。
- 已定案（user，不要再問）：規格全部；小標記用 A「GEN」右上角字牌（user 2026-12-16 看小樣選的）。
- agent 決定、user 沒逐項確認（收尾時列給 user）：計畫「不一樣的地方 ### 2」全部（`from_png` 讀不了就當一般 PNG——發現 3 會改它、上限 64／10,000、輸出序號非 0 算不認得、狀態列只算 frames、網站相機欄顯示 ComfyUI、app 資訊欄 `ComfyUI · 寬×高`）；修審查時定的上限數字；計畫「和規格不一樣、agent 決定的地方」；單元 1 修審查的決定（`ispe` 壞檔不修、nclx-only 兩平台顏色不同、AVIF 不支援、有 alpha 的 HEIC 保留透明）。
- 注意：
  - **user 要知道**（還沒親自回覆）：單元 1 合進 main 後，在 Windows 上從原始碼編 app 要先裝夠新的 vcpkg 和 `libheif[core,libde265]`（README 有寫）；Releases 的安裝檔不受影響；安裝後 Windows app 開得起來要下一次發版後 user 確認。等 user：用自己 ComfyUI 生成的 2～3 張真圖匯入試（順便看發現 4 的節點）。
  - **每一條 Bash 都要先 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`**。改了 Rust 要重編 bridge：`cargo build --manifest-path src-tauri/Cargo.toml --features bridge`。只跑一個 e2e：`pnpm exec vite build --logLevel warn` 後 `node e2e/run-browser.ts --no-build <名字>`。暫時的探測程式放 `src-tauri/examples/` 用完刪；probe release 編譯第一次約 8 分鐘，用 `run_in_background`。
  - 網站真的建置要在暫存 `site/` 複本做，不要在 repo 的 `site/src/data/photos/` 放測試資料。
  - `e2e/run.ts` 是 Home 產生的檔，不要改。不要推 `content`。`cargo fmt --check` 本來就不過。repo 是 public。`site/` 用 npm。iPhone 真檔 `/Users/zuexx/Downloads/IMG_7187.heic` 不能提交、不能貼內容。

## 2026-12-16 ComfyUI 單元 2 `renders` 審查時的紀錄（4 條發現，見 `.decisions/audit-renders.md`）
- 結果：Python 拼 PNG（壞 CRC、截斷、壓縮炸彈、放大的節點圖），暫時 probe 跑分支真的 `identify`／`process`、`/usr/bin/time -l` 量記憶體；網站和 app 讀程式。JSON 太深、`finish()` 不解壓 IDAT（72 MB PNG `identify` 10 ms）、一般 PNG 不被誤認、網站跳脫和 frames 分流、`photo-audit` 形狀都沒問題（捨棄的懷疑寫在報告）。下面是這個 session 開始時拿到的交接的重點：目標是獨立審查 PR #56 `9551962`，只報不改；審查重點是 prompt 解析和惡意 JSON／zTXt、`from_png` 讀不了的 PNG、生成圖不漏進 Frames、`identify`／`process` 一致、網站跳脫。

## 2026-12-16 ComfyUI 單元 2 `renders` 實作時的紀錄（PR #56，CI 全過，等審查）
- 結果：做完，user 從三種小樣選了 A「GEN」字牌；本機和 CI 全過，細節見計畫「實作完和上面寫的不一樣的地方 ### 2」和 PLAN.md。下面是這個 session 開始時拿到的交接。
- 目標：實作 HEIC＋ComfyUI 計畫單元 2 `renders`（ComfyUI 生成的 PNG 認出來、讀正向 prompt，網站獨立 `/renders/`），開 PR 合進 main，之後交給獨立審查 session。
- 現況：main `bbf37ed`（PR #55 已合：單元 1 `heic`＋修審查）。沒有 worktree、沒有沒提交的程式改動；main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（開 worktree 後複製進去一起提交，main 再 `git checkout HANDOFF.md`）。PR #55 本機：vitest 508、cargo lib 209（1 個 ignored 是 `--release`）、bridge 16；build、lint、clippy、deny 過；`pnpm e2e:browser` 24 個流程過；CI 全過（run 49728774664，Windows test 21 分、e2e-app 28 分）。
- 下一步：讀計畫 `contact-sheet/docs/plans/2026-12-16-heic-comfyui.md` 的「資料形狀」和「### 2. `renders`」→ 開 worktree `contact-sheet/.claude/worktrees/renders`（分支 `feat/renders`）→ **app 的格狀小標記先出小樣給 user 看、等確認再做那一塊**（計畫和 Home 最高原則；其他後端、網站部分可以先做）→ 照計畫寫測試再實作 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser`、`site/` 的 `npm run check` 全過 → 計畫補「實作完和上面寫的不一樣的地方 ### 2」、PLAN.md 加一行 → commit（`git commit -F <檔>`，`run_in_background`；pre-commit hook 會跑 build／lint／test／clippy，跟 e2e 同時跑會等 cargo 鎖）→ PR（`gh pr create --body-file`，附測試數字）→ CI 全過 → **單元 2 標了審查：不要自己 merge，交接給 `/next-session --repo contact-sheet --task review --name "renders 審查"`**（照 Home `docs/workflow.md` 和 pstack）。
- 已定案（user 2026-12-16，不要再問）：規格 `contact-sheet/docs/specs/2026-12-16-heic-comfyui-design.md` 全部（ComfyUI：PNG 的 `prompt` 區塊找正向 prompt、找不到就拒絕匯入；網站獨立 `/renders/`；只存 prompt，不存其他 ComfyUI 資料）。先做 HEIC 再做 ComfyUI（HEIC 已完成）。
- agent 決定、user 沒逐項確認（收尾時列給 user）：計畫「和規格不一樣、agent 決定的地方」（讀不到 prompt 的圖列表時就是 ✗、網站生成圖測試在暫存複本跑等）；單元 1「不一樣的地方 ### 1」裡修審查的決定（`ispe` 壞檔不修、nclx-only 兩平台顏色不同先不修、AVIF 照規格不支援、有 alpha 的 HEIC 保留透明）。
- 注意：
  - **user 要知道**（還沒親自回覆）：單元 1 已合進 main，從此在 Windows 上從原始碼編 app 要先裝夠新的 vcpkg（2026.10.16 正式版太舊）和 `libheif[core,libde265]`，README 有寫。Releases 的安裝檔不受影響。安裝後的 Windows app 真的開得起來還沒驗，下一次發版後 user 在 Windows 裝起來確認。
  - vcpkg 快取 key 現在帶 runner `ImageVersion`：映像每週換版後第一次 Windows job 會重編 libheif 4–6 分鐘，之後命中（PR #55 實測：新 key 沒命中、243 秒、存起來）。
  - 遠端分支：單元 1 是從 `feat/heic-import` 開 PR（原本的 `origin/feat/heic` 是 WIP，要 force-push 會被 auto mode 擋，改推新分支），兩個都已刪。
  - 跑 cargo 前 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`；改了 Rust 要重編 bridge：`cargo build --manifest-path src-tauri/Cargo.toml --features bridge`。只跑一個 e2e：`pnpm exec vite build --logLevel warn` 後 `node e2e/run-browser.ts --no-build <名字>`。暫時的探測程式放 `src-tauri/examples/` 用完刪。清 worktree 前先刪 `src-tauri/target/debug/bridge` symlink（如果有）。
  - `e2e/run.ts` 是 Home 產生的檔，不要改。`// SAFETY:` 註解只能一行。不要推 `content`。`cargo fmt --check` 本來就不過。repo 是 public。`site/` 用 npm。
  - iPhone 真檔 `/Users/zuexx/Downloads/IMG_7187.heic` 不能提交、不能貼內容（私人照片、有 GPS）。

## 2026-12-16 HEIC 單元 1 修審查（PR #55，已合）
- 審查 6 條（`.decisions/audit-heic.md`）：主圖看 `pitm`（Mac 改用 `CGImageSourceGetPrimaryImageIndex`）、`avif`／`avis` 品牌不算 HEIC、有 alpha 的 HEIC 兩平台交 RGBA 保留透明、vcpkg 快取 key 加 `ImageVersion` 四條修了；1–3 先寫了 4 個會紅的測試（fixture `two-primary-second.heic`、`corners.avif`、`rgba.heic`、`rgba.png`，審查用 `heif-enc` 產生）。`ispe` 壞檔不修（Mac 看不出真正的編碼尺寸，只擋 Windows 一樣不一致）；nclx-only 色差寫明兩邊不一樣。probe 重跑確認，細節在計畫「不一樣的地方 ### 1」。

## 2026-12-16 HEIC 單元 1 審查時的紀錄（6 條發現，見 `.decisions/audit-heic.md`）
- 結果：Mac 用暫時的 probe 跑分支真的 `process`，libheif（Homebrew）解同一批檔比對；讀 CI log。irot 0–3、EXIF 和 irot 不一致、TooLarge、10-bit、灰階、打包內容都沒問題（捨棄的懷疑寫在報告）。下面是這個 session 開始時拿到的交接的重點：目標是獨立審查 `feat/heic` `7250fd7`，只報不改；審查重點是兩平台一致（irot／imir／clap）、`unsafe`、TooLarge、色彩（nclx、灰階、alpha）、`lens_name`、Windows 打包和 vcpkg。

## 2026-12-16 HEIC 單元 1 實作時的紀錄（已 commit：`feat/heic` `7250fd7`，交給審查）
- 結果：做完、本機和 CI（Mac、Windows test、Windows e2e-app、打包）全過，細節見計畫單元 1「實作完和上面寫的不一樣的地方」。下面是這個 session 開始時拿到的交接。
- 目標：照計畫 `contact-sheet/docs/plans/2026-12-16-heic-comfyui.md` 實作單元 1 `heic`（Mac ImageIO、Windows libheif＋libde265 匯入 iPhone HEIC；iPhone 鏡頭名稱縮短）。計畫標「審查」：做完 commit、**不開 PR**，交給獨立審查 session。
- 現況：main 在 `0b0db1f`（#54 計畫合併），沒有開著的 worktree、PR 或分支。#54 CI 全過。最後一次本機全測見 PLAN.md 2026-12-12 輸入防呆（vitest 508）。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（開 worktree 時帶過去一起提交，main 再 `git checkout HANDOFF.md`）。
- 下一步：讀計畫（「已實測的前提」全部、「做法比較」、「資料形狀／後端」、「### 1. `heic`」、「和規格不一樣、agent 決定的地方」）和規格 `contact-sheet/docs/specs/2026-12-16-heic-comfyui-design.md` → 開 worktree `contact-sheet/.claude/worktrees/heic`（分支 `feat/heic`）→ **第一步先驗 Windows 建置**：只加 `libheif-rs`（`cfg(windows)`）、一個解 HEIC 的測試、composite action `.github/actions/libheif/action.yml`（`vcpkg install libheif[core,libde265]:x64-windows`、`VCPKGRS_DYNAMIC=1`、binary cache），push 分支看 Windows CI 能不能編、測試找不找得到 DLL、vcpkg 編多久（push 分支會跑 CI，但不開 PR；用 `gh run list --branch feat/heic`）。過不了就停下來把錯誤和選項給 user → 用 `examples/make-heic.rs`（呼叫 `sips`）產生測試 HEIC 提交進 repo → 先寫會紅的 Rust 測試（計畫單元 1 列的每一條）→ 實作 `src-tauri/src/photo/heic.rs`、`process.rs` → e2e `import` 改 HEIC 成功、`.MOV` ✗ → release.yml 打包 DLL＋`workflow_dispatch` 驗 NSIS 內容 → README「Windows 上從原始碼編譯」 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser` 全過 → 計畫單元 1 補「實作完和上面寫的不一樣的地方」、PLAN.md「目前進度」加一行 → commit（不開 PR）→ `/next-session --repo contact-sheet --task review --name "HEIC 單元1 審查"`（報告寫 `contact-sheet/.decisions/audit-heic.md`）。
- 已定案（user 2026-12-16，不要再問）：規格全部。HEIC：Mac ImageIO、Windows libheif＋libde265，不要任何付費方案（不用 WIC／微軟 HEVC 擴充功能）；iPhone 鏡頭縮成「6.765mm f/1.78」；Live Photo `.MOV`、ProRAW、HDR 增益圖不做，連拍只取主圖。先做 HEIC 再做 ComfyUI。
- agent 決定、user 沒逐項確認（收尾時列給 user）：計畫「和規格不一樣、agent 決定的地方」：HEIC 方向看 `irot` 不看 EXIF；LGPL 授權說明放安裝檔 `THIRD-PARTY-NOTICES.txt`＋README（app 沒有關於頁）；HEIC 在匯入視窗沒有小圖；讀不到 prompt 的圖列表時就是 ✗；網站生成圖測試在暫存複本跑。
- 注意：
  - **user 要知道**（side agent 2026-12-16 已提醒 user）：單元 1 合進 main 後，在 Windows 上從原始碼編 app 要先裝 vcpkg 和 `libheif[core,libde265]`，不然編不過；README 要寫清楚，收尾時再提醒 user 一次。從 Releases 下載的安裝檔不受影響。
  - vcpkg 的 libheif **預設功能 `hevc` 是 x265（GPL）**，一定要 `[core,libde265]`；不要用 `libheif-sys` 的 `embedded-libheif`（會打開 x265、靜態連結）。打包後列一次 vcpkg `installed/x64-windows/bin`，確認沒有 x265。
  - HEIC 一律「解碼器自己轉正」：Windows libheif 預設 decode（會套 irot／imir／clap）；Mac `image_at_index` 回原始方向，照 `kCGImagePropertyOrientation`（來自 irot）轉。轉完**不再**套 EXIF 方向，否則直拍轉兩次。
  - 兩邊都交出「原始值＋ICC」走現有 `to_srgb`（lcms2）：Mac 畫進 CGImage 自己的色彩空間（不是 sRGB context）、ICC 用 `CGColorSpace::icc_data`；libheif 用 `color_profile_raw()`（iPhone 是 `prof`，沒有 nclx）。
  - 實驗程式（暫存，可能被清掉）：`/private/tmp/claude-501/s/894437233688/scratchpad/heicx`（`objc2-image-io` 的寫法、libheif 的寫法、`diff` 比兩個解碼器）。Mac 上編它要 `PKG_CONFIG_PATH=/usr/local/lib/pkgconfig`（Homebrew libheif 1.21.2，只做實驗，app 在 Mac 不連 libheif）。產生 fixture 的方法：自己產生的 JPEG（Apple EXIF、GPS、`/System/Library/ColorSync/Profiles/Display P3.icc`）→ `sips -s format heic in.jpg --out out.heic`；`irot-only` 是把 EXIF Orientation 的 bytes `01 12 00 03 00 00 00 01 00 06` 改成 `…00 01`。
  - 這台電腦有 iPhone 真檔（例如 `/Users/zuexx/Downloads/IMG_7187.heic`），只能拿來本機比對，**不能提交、不能貼內容**（私人照片、有 GPS）。
  - Windows 上 DLL 缺了 app 會整個打不開（隱式連結），所以打包驗證一定要做。
  - 其他照下面 2026-12-11 那段「注意」：跑 cargo 前 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`；動了 `src-tauri/` 就自己編 bridge（`cargo build --manifest-path src-tauri/Cargo.toml --features bridge`），不要 symlink main 的；worktree 裡 `pnpm install --frozen-lockfile`；commit 用 `git commit -F <檔>`、`run_in_background`（pre-commit 跑 `pnpm check`）；`gh pr checks --watch` 在 checks 註冊前會直接結束；macOS runner 排不到就 `gh run rerun <id> --failed`；不要推 `content`；`cargo fmt --check` 本來就不過；repo 是 public。

## 2026-12-16 寫 HEIC＋ComfyUI 計畫時的紀錄（已合：#54）
- 結果：先實測五件事再寫計畫（`sips` 保留 EXIF、kamadak-exif 讀 HEIC、方向看 irot、兩個解碼器平均差 0.12–0.24、vcpkg 預設帶 x265、ComfyUI 的 prompt 是 tEXt），細節在計畫「已實測的前提」。下面是這個 session 開始時拿到的交接。
- 目標：照規格 `contact-sheet/docs/specs/2026-12-16-heic-comfyui-design.md` 寫實作計畫 `contact-sheet/docs/plans/2026-12-16-heic-comfyui.md`（Home `docs/workflow.md` 步驟 2，`/pstack` 功能劇本第 1–3 步），兩個單元：1 HEIC、2 ComfyUI。計畫 PR 合進 main 後交給實作 session。
- 現況：規格在 PR `docs/heic-comfyui-spec`（合了才開這個 session）。main 沒有其他開著的 worktree／PR。最後一次本機全測見 PLAN.md 2026-12-12 輸入防呆（vitest 508）。
- 下一步：讀規格、PLAN.md（「grill-me 額外分支」、技術路線）、`contact-sheet/docs/plans/2026-12-09-app-v1.md`（計畫格式：資料形狀、每個單元的範圍／測試／要不要獨立審查、「實作完和上面寫的不一樣的地方」）→ 讀程式：`src-tauri/src/photo/process.rs`（`identify`、`is_supported`、`decode`、`read_exif`、`to_srgb`、`webp_has_metadata`）、`import.rs`（`scan`、`origin_of`、不認得的機型）、`record.rs`（`PhotoRecord`、`Origin`）、`test_images.rs`、`examples/make-fixtures.rs`、`Cargo.toml`、`deny.toml`、`.github/workflows/test.yml`、`release.yml`（Windows job 要加 vcpkg）、`site/src/lib/photos.ts`、`cameras.ts`、`rehype-photos.ts`、`site/scripts/verify-photos.ts`（JSON 欄位白名單要加 `render`）、`site/src/pages/photos/`、`cameras/`、`layouts/Base.astro`（導覽）、app `src/components/EditPanel.tsx`／`Single.tsx`、格狀元件 → 先查事實寫進計畫「已實測的前提」：
  1. Mac ImageIO 從 Rust 怎麼叫（`objc2-image-io`／`core-graphics` 等 crate 的授權、能不能拿到 ICC 和 EXIF 屬性），寫個小實驗解一張 `sips -s format heic` 產生的檔。
  2. Windows：`libheif-rs`／`libheif-sys` 版本、vcpkg 編 libheif＋libde265 成 DLL 的 triplet（`x64-windows` 動態），Tauri 安裝檔怎麼帶 DLL（`bundle.resources` 或放 exe 旁），CI 時間；Linux job 怎麼不編 libheif（`cfg(target_os)`）。
  3. `kamadak-exif` 0.6 讀 HEIC EXIF 的實測。
  4. `png` crate 讀 `tEXt`／`iTXt`／`zTXt`；ComfyUI 存的 `prompt` 是哪一種（PIL `PngInfo.add_text`）。
  5. `sips` 產生的 HEIC 能不能帶 Apple 的 Make／Model／LensModel（`sips` 不能寫 EXIF 的話，用 JPEG 先寫 EXIF 再轉，確認有沒有保留）。
  → 寫計畫（資料形狀：`PhotoRecord.render: Option<Render>`、bindings、網站 `Photo` 型別；每個單元一個 PR；單元 1 標審查（原圖安全、兩平台一致、LGPL 打包），單元 2 標審查（prompt 解析、生成圖不漏進 Frames／Bodies））→ 開 worktree `contact-sheet/.claude/worktrees/heic-comfyui-plan`（分支 `docs/heic-comfyui-plan`）→ PR（`gh pr create --body-file`）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree → `/next-session --repo contact-sheet --task impl --name "HEIC 單元1 實作"`。
- 已定案（user 2026-12-16，不要再問）：規格全部。重點：
  - HEIC：Mac 用 ImageIO、Windows 用 libheif＋libde265（不要任何付費方案，不用 WIC／微軟 HEVC 擴充功能）；iPhone 鏡頭名稱縮成「6.765mm f/1.78」；Live Photo `.MOV`、ProRAW、HDR 增益圖不做，連拍只取主圖。
  - ComfyUI：PNG 有 `prompt` 區塊才算生成的圖；找不到正向 prompt 就拒絕匯入（寫出認不得的節點名稱）；沒有這個區塊的 PNG 照一般照片匯入；不做手動開關。只取正向 prompt（不要反向 prompt、checkpoint、LoRA、seed 等，user：「主要只在意 prompt」），不存 workflow、不存原圖（和照片一樣）。只認 ComfyUI。
  - 網站獨立一區「Renders」`/renders/`，不進 Frames／Bodies；單張頁那行顯示「ComfyUI · 寬×高」，prompt 等寬字放說明下面；文章可以放生成的圖。app 格狀有小標記，單張顯示 prompt（唯讀）。
  - 生成時間用檔案修改時間；重複判斷沿用現在的規則。先做 HEIC 再做 ComfyUI，一份計畫。
- 注意：
  - user 手上沒有 ComfyUI 的 PNG（在家裡的電腦），自動測試用程式產生的 PNG；真圖驗收是「等 user」。
  - Windows CI 產生不了 HEIC，測試用的 HEIC 要提交進 repo（在 Mac 上產生）。
  - 生成圖的小標記樣式實作時出小樣給 user 看（Home 最高原則：UI 先出小樣）。
  - 其他照下面 2026-12-11 那段「注意」（`CARGO_TARGET_DIR`、worktree 裝套件、截圖方式、commit 用 `-F`、不推 `content`、repo public）。

## 2026-12-12 發版和自動更新時的紀錄（已合：#46、#47；之後 #51 輸入防呆）
- 目標：沒有排定的功能。user 先用 app 一段時間再說要調整什麼（user 2026-12-12）。user 說要發第一版時跑 `pnpm release`（從 `0.1.0-beta.0` 出 `0.1.0`），等 Actions 打包完，確認 Releases 有 `.dmg`、`-setup.exe`、`latest.json`。
- 現況：發版和自動更新（`feat/release`）做完，見 PLAN.md 2026-12-12 和 README「發版」。repo 維持 public（user 2026-12-12 決定不改 private）。簽章私鑰在 user 電腦 `~/.tauri/contact-sheet.key`；repo secret `TAURI_SIGNING_PRIVATE_KEY` 要 user 允許後才設得上（auto mode 擋 `gh secret set`），沒設的話 release.yml 會簽章失敗。
- 下一步：等 user：發版（`pnpm release`，一定先問 user）、在 Windows 上 clone repo 裝 app 試用。
- 已定案（user，不要再問）：repo 維持 public；Windows 版也要；release 照 Kumiko（雲端打 Mac＋Windows、自動更新）。之前的定案見下面 2026-12-11 那段。
- agent 決定、user 沒逐項確認（收尾時列給 user）：一篇壞文章會擋住整次發布；「插入圖片」不開視窗、插入後結尾多空一行；版號一律正式版 X.Y.Z（`releases/latest` 不看預覽版）；自動更新開啟 5 秒後和每 6 小時檢查、沒有手動「檢查更新」按鈕；`webpki-root-certs`（CA 憑證清單，CDLA-Permissive-2.0）在 `deny.toml` 單獨放行（updater 需要，Kumiko 也這樣）。
- 注意：跑 cargo 前 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`。bridge 沒註冊 updater，`update_check`／`update_install` 回「這個版本不能自動更新」，e2e 用 `fake()`。其他照下面 2026-12-11 那段的「注意」。

## 2026-12-11 表單縮圖時的紀錄（已合：#45）
- 目標：文章表單的「封面」和「文末印樣」欄位改成顯示照片縮圖（現在只顯示 id 文字，user 之前說要再改）。做完截圖給 user 看觀感，合進 main。
- 現況：main 在 `7f92177`（#44 合併），沒有開著的 worktree、PR 或分支；main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（開 worktree 時帶過去一起提交，main 再 `git checkout HANDOFF.md`）。文章編輯器 6 個單元都合了（#38 單元 6＋修審查、#39 一鍵改日期），另一個 session 合了 #43（網址欄離開就套用），#44 網站卡片改成底片。最後一次本機全測（#39）：vitest 446、cargo lib 190（另 1 個 `--release`）、bridge 16；build、lint、clippy、deny 過；`pnpm e2e:browser` 22 個流程全過。#44 時 `cd site && npm run check` 過（node:test 28）。user 已經用 app 真的發布過 3 次（#40–#42），網站上有一篇「淡水，還在嗎？」（`site/src/content/posts/2008-01-20.md`）。
- 下一步：讀 `contact-sheet/src/components/PostForm.tsx`（`pf-cover`、`pf-photos` 兩塊，約 115–135 行：封面是 `chip mono` 顯示 id＋×，文末印樣是 id 清單＋↑↓×）、`contact-sheet/src/hooks/usePhotoImage.ts`（`usePhotoImage(id, size)`，照片條和格狀用它拿縮圖）、照片條的格子樣式（`src/styles/app.css` 的 `.post-strip`）、計畫 `contact-sheet/docs/plans/2026-12-10-post-editor.md` 單元 5「實作完和上面寫的不一樣的地方」→ 開 worktree `contact-sheet/.claude/worktrees/form-thumbs`（分支 `feat/form-thumbs`）→ 先寫會紅的 e2e（例如 `post-photo` 加：設封面／加印樣後表單裡出現 `img`，id 不存在時顯示「找不到」）→ 實作（縮圖用 640，小格；找不到的照片要看得出來；保留 ↑↓× 和清掉封面）→ `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser` 全過 → 截圖給 user（**等 user 看過觀感再開 PR**）→ 計畫單元 5「不一樣的地方」補一條、PLAN.md「目前進度」加一行 → PR（`gh pr create --body-file`，附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree。
- 已定案（user，不要再問）：
  - 規格全部；單元 3 截圖後改的範圍（不做預覽、四種顏色、每篇一種字型、不插入照片以外的檔案）；單元 4 工具列、網站字型；單元 5 照片條；新文章網址跟著日期。
  - 發布前檢查的日期分界（2026-12-11）：維持擋下（只有 ISO 和兩邊引擎都讀得了的少數形狀放行／提醒），加一鍵改日期（#39 已做）。
  - 網站卡片（2026-12-11，#44）：全部卡片上下片邊有孔、格號和日期印在下片邊、沒照片的文章是片基色空框＋大號淡色兩碼格號。不要再改回印內文。
- agent 決定、user 沒逐項確認（收尾時列給 user，不要開頭問）：一篇壞文章會擋住整次發布（理由：網站建置本來就整個失敗）；單元 5 的「插入圖片」不開視窗、插入後結尾多空一行。
- 注意：
  - 跑 cargo 前 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`（commit 時 pre-commit 也要，不然冷編譯 10 分鐘）。e2e 要 bridge：沒動 `src-tauri/` 就 `mkdir -p src-tauri/target/debug && ln -sf /Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target/debug/bridge src-tauri/target/debug/bridge`，清 worktree 前刪。只跑一個流程：`pnpm exec vite build --logLevel warn` 後 `node e2e/run-browser.ts --no-build <flow>`。
  - worktree 裡 `pnpm install --frozen-lockfile`；`site/` 要建置就在 worktree 裡 `npm ci`（main 的 `site/node_modules` 是舊的，少字型套件，不要 symlink 它）。
  - 截圖：auto mode 擋「開本機伺服器＋無頭瀏覽器截圖」那種指令（2026-12-11 被擋三次）。app 的截圖用 `pnpm e2e:browser` 流程的 `shot()`（輸出在 `e2e/out-browser/<flow>/`），不要自己另寫腳本開伺服器；網站要給 user 看就請 user 自己用 `!` 跑。
  - 文章在 app 外被改過時，e2e 要 `window.dispatchEvent(new Event("focus"))` 才會重讀列表。e2e 的 `s.type` 是整個換掉（fill）；尾端打字用 `execCommand("insertText")`。
  - 不要跑 `tsc -b`。元件裡不能寫 effect。介面文字 `tr("中文")`，英文放 `src/locales/en.ts`。commit 用 `git commit -F <檔>`、`run_in_background`。`gh pr checks --watch` 在 checks 註冊前會直接結束（先等）。不要推 `content`、不要對真的 GitHub 發布。`cargo fmt --check` 本來就不過。repo 是 public。
  - 別的 session 可能同時改同一個地方（這次 #43 和這邊都在改首頁卡片）：開工前 `git worktree list`、`gh pr list` 看一下。

## 2026-12-11 文章編輯器單元 6 修審查＋一鍵改日期＋底片卡片時的紀錄（已合：#38、#39、#44）
- 結果：審查 4 條全修（mdast 解析、`list_posts` 回 `nested`、日期固定規則、空檔名／`slug: ../x`），52 次真的 `astro build` 0 個「app 說可以、建置失敗」；user 看過日期分界決定維持擋下＋一鍵改日期（#39）；user 回報首頁沒照片的文章是黑塊，看預覽調成底片卡片（#44，取代另一個 session #43 的印內文版本）。細節見 PLAN.md 和計畫單元 6「不一樣的地方」。下面是這個 session 開始時拿到的交接。
- 目標：修文章編輯器單元 6 `posts-links` 的審查發現，合進 main。報告 `contact-sheet/.decisions/audit-posts-links.md`（gitignored）。照 Home `.claude/skills/pstack/SKILL.md`「新的實作 session 收到報告後」逐條判斷：成立的先寫會紅的測試再修；不修的寫明理由進計畫單元 6「實作完和上面寫的不一樣的地方」。
- 現況：worktree `contact-sheet/.claude/worktrees/posts-links`，分支 `feat/posts-links`（沒 push、沒開 PR），實作 `894df11`＋交接 `3cd6b50`，從 main `b31a34c` 長出來。審查沒改程式，worktree 沒有沒提交的改動（暫時的 e2e 流程已刪）。`src-tauri/target/debug/bridge` 是指到 main 的 symlink（清 worktree 前刪）。上次本機全測：vitest 437、cargo lib 189（另 1 個 `--release`）、bridge 16；build、lint、clippy、deny 過；`pnpm e2e:browser` 22 個流程過。main 工作目錄的這份 `contact-sheet/HANDOFF.md` 是未提交的新版：複製進 worktree 一起提交，main 再 `git checkout HANDOFF.md`。
- 四條發現（細節、重現在報告；腳本在 `contact-sheet/.decisions/audit-posts-links-probe/`）：
  1. （中）參考式圖片：`[r]: photo&#58;<id>`、`[r]: photo\:<id>`、定義放在引言／清單裡、`[r]: ./a.jpg`（本機圖片）→ `problems()` 空、`astro build` 失敗。方向：用 remark（mdast）解析內文取 `image`／`imageReference`＋`definition`，不要再靠 regex。
  2. （中）`site/src/content/posts/` 子資料夾裡的 `.md`：網站 `glob('**/*.md')` 會讀，`posts::list` 只讀第一層 → 完全不檢查，建置失敗。
  3. （中低）日期 `"December 10, 2026 at 2:30 PM"`、`"2026-12-10T14:30:60"`：app（WebKit JSC）`new Date` 讀得了 → 只給 `oddDate` 提醒、照樣能發布；網站（Node V8）讀不了 → 建置失敗。vitest 在 Node 跑，測不到（Node 裡是 `badDate`）。方向：不靠引擎的 `new Date`，用固定規則判斷。
  4. （低）檔名 slugify 後是空的（`!!!.md`、`🎉.md`）→ `ID must be a non-empty string`；`slug: ../x` → `NoMatchingStaticPathFound`。只有外面放進來的檔會這樣；值不值得修自己判斷。
- 下一步：讀報告 → 逐條判斷 → 先寫會紅的測試（vitest `postCheck.test.ts`；發現 2 可能要 Rust `posts_tests.rs` 或 vitest）→ 修 → 用 `.decisions/audit-posts-links-probe/probe.ts` 在暫存 `site/` 複本重跑確認（用法在報告「重現方式」；腳本裡 import 的絕對路徑指到這個 worktree 的 `src/postCheck.ts`，發現 2 的案例要改成把子資料夾的檔也交給 `problems()` 或照新介面改）；發現 3 用報告寫的 JSC 打包法在 `jsc` 裡跑一次 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser` 全過 → 計畫 `contact-sheet/docs/plans/2026-12-10-post-editor.md` 單元 6「不一樣的地方」補修審查、PLAN.md「目前進度」加單元 6 一行（附審查結果）→ commit（`git commit -F <檔>`，pre-commit 幾分鐘，`run_in_background`）→ merge main → push → PR（`gh pr create --body-file`，附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree（先刪 bridge symlink）→ 收尾把「給 user 的」列給 user。
- 已定案（user，不要再問）：
  - 規格全部；單元 3 看過截圖後改的範圍（不做預覽、四種顏色、每篇一種字型、不插入照片以外的檔案）。
  - 單元 4 工具列、網站字型；單元 5 照片條：user 看過截圖說可以（2026-12-11）。
  - 新文章網址跟著日期（#35）。
- agent 決定、user 沒逐項確認（收尾時列給 user）：
  - **擋下 vs 只提醒**：會讓建置失敗的和規格說要擋的停用發布鍵；不認得的 `ink-`、形狀不對但讀得了的日期只提醒。發現 3 顯示「只提醒」的日期不保證建置會過，改日期判斷時連同這個分界給 user 看。
  - 發布檢查掃全部文章：一篇外面放進來的壞文章會擋住所有發布（和網站建置一致）。
  - 計畫單元 6「實作完和上面寫的不一樣的地方」其他條；單元 5 的「插入圖片」不開視窗、結尾多空一行、表單的封面／文末印樣顯示 id 文字（user 要再改）。
- 注意：
  - 跑 cargo 前 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`。動了 `src-tauri/` 就不能用 main 的 bridge symlink：刪 symlink、`cargo build --manifest-path src-tauri/Cargo.toml --features bridge` 自己編。只跑幾個 e2e：`pnpm exec vite build --logLevel warn` 後 `node e2e/run-browser.ts --no-build <flow>`。
  - 暫存 `site/` 複本：`rsync -a --exclude node_modules --exclude dist --exclude .astro <worktree>/site/ <暫存>/site/` 再 symlink `node_modules`。不要在 worktree 的 `site/src/content/posts/` 放測試文章。
  - 網站的 `inlineIds`（`site/src/lib/posts.ts`）掃原始內文的 `](photo:<id>)`，HTML 註解、程式碼裡的也算（建置會失敗），app 的檢查要保留這個行為。
  - e2e 的 `s.type` 是整個換掉（fill）；尾端打字用 `execCommand("insertText")`。發布視窗的 e2e 用本機 bare repo，不要對真的 GitHub 發布、不要推 `content`。不要跑 `tsc -b`。`cargo fmt --check` 本來就不過。repo 是 public。元件裡不能寫 effect。介面文字 `tr("中文")`，英文放 `src/locales/en.ts`。

## 2026-12-11 文章編輯器單元 6 審查時的紀錄（4 條發現，見 `.decisions/audit-posts-links.md`）
- 結果：在暫存 `site/` 複本跑真的 `astro build`（約 45 個新案例）、JSC／V8 比 42 個日期字串、在 JSC 跑打包的 `problems()`、暫時 e2e 流程（`jump` 衝突／已刪、快速切模式，已刪）。捨棄的懷疑寫在報告。下面是這個 session 開始時拿到的交接。
- 目標：獨立審查文章編輯器單元 6 `posts-links`（照片編輯欄「用在」、發布前檢查、草稿提醒、`commitMessage` 分新增／更新／刪除文章）。你沒看過實作過程，照 Home `.claude/skills/pstack/SKILL.md`「拷問改動」做：試著弄壞、每個發現用實際執行證明，只報不改。報告寫 `contact-sheet/.decisions/audit-posts-links.md`（目標、發現附重現方式、捨棄的懷疑）。
- 現況：worktree `contact-sheet/.claude/worktrees/posts-links`，分支 `feat/posts-links`（沒 push、沒開 PR），實作 `894df11`＋這份交接的 commit，從 main `b31a34c` 長出來。沒有沒提交的改動。worktree 已經 `pnpm install`、`site/` 已經 `npm ci`；`src-tauri/target/debug/bridge` 是指到 main 的 symlink（這個分支沒動 `src-tauri/`，可以直接用；清 worktree 前刪）。本機全測：vitest 437（401 → 437）、cargo lib 189（另 1 個 `--release`）、bridge 16；build、lint、clippy、deny 過；`pnpm e2e:browser` 22 個流程全過（`post-publish`、`post-used` 是新的）。commit 時 pre-commit `pnpm check` 也過。沒動 `site/`。
- 範圍：`git diff b31a34c..feat/posts-links`。新檔 `src/postCheck.ts`(+test)、`src/hooks/usePostList.ts`、`e2e/flows/post-publish.ts`、`post-used.ts`；改 `src/postFile.ts`（`frontData`）、`src/postUse.ts`（`mentions`、`usedIn`、`usesOf`）、`src/commitMessage.ts`、`src/App.tsx`、`src/components/EditPanel.tsx`／`Single.tsx`／`PublishDialog.tsx`／`PostEditor.tsx`（`frontProblem` 搬到 `postCheck.ts`）、`src/hooks/usePosts.ts`（`jump`）、`src/hooks/usePublish.ts`（`show` 先清 `snapshot`、`syncMain` 失敗也重讀）。計畫 `contact-sheet/docs/plans/2026-12-10-post-editor.md`「### 6. `posts-links`」和底下「實作完和上面寫的不一樣的地方」；規格 `contact-sheet/docs/specs/2026-12-10-post-editor-design.md`「反目標」「欄位」。
- 審查重點：
  - 反目標「發布會讓網站建置失敗的文章」：`problems()` 沒有擋下（空的，或只有 `warnsOnly` 的 `oddDate`／`badInk`）的寫法，真的 `astro build` 都會過嗎。實作時的實測腳本在 `contact-sheet/.decisions/posts-links-buildcheck.ts`（gitignored；用法：把 worktree 的 `site/` 複製到暫存資料夾、`node_modules` symlink 過去，`<worktree>/node_modules/.bin/jiti posts-links-buildcheck.ts <暫存>/site [案例名…]`；腳本裡 import `postCheck.ts` 的絕對路徑指到這個 worktree），27 個案例結果寫在計畫「不一樣的地方」最後的「實測」。再想想沒測到的：Markdown 裡其他會變成 `<img>` 的寫法、跳脫字元、`photo:` 大寫、HTML 註解、程式碼區塊、別的 frontmatter 寫法（BOM、`---` 前有空行、TOML）、日期在 JavaScriptCore（app 是 WebKit）和 V8（網站建置是 Node）判斷不一樣的字串。
  - 擋下 vs 只提醒的分界（見下面「agent 決定」）是否合理；只提醒的會不會其實讓建置失敗。
  - 「用在」：和後端 `store::mentions` 結果一致（共用 `src-tauri/tests/fixtures/mentions.json`）；列表什麼時候會是舊的（在文章模式改了內容再切回格狀、外面改了檔案、發布後）；`jump` 在衝突、新文章還沒建檔、跳到同一篇、跳到已刪的文章時。
  - 發布視窗：重讀文章前能不能按發布（`snapshot` 為 null 時不能）；`list_posts` 失敗時停用；改網址算「新增＋刪除」的 commit 訊息。
- 下一步：審查 → 報告 → `/next-session --repo contact-sheet --task fix --name "文章編輯器 單位6 修審查"`。修審查的 session：成立的先寫會紅的測試再修 → 全測 → 計畫補「不一樣的地方」、PLAN.md 單元 6 那行補審查結果 → commit → merge main → push → PR（`gh pr create --body-file`，附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree（先刪 bridge symlink）。
- 已定案（user，不要再問）：
  - 規格全部；單元 3 看過截圖後改的範圍（不做預覽、四種顏色、每篇一種字型、不插入照片以外的檔案）。
  - 單元 4 工具列、網站字型；單元 5 照片條：user 看過截圖說可以（2026-12-11）。
  - 新文章網址跟著日期（#35）。
- agent 決定、user 沒逐項確認（收尾時列給 user）：
  - **擋下 vs 只提醒**：實作途中 side agent 提醒 user「發布前檢查比網站本身嚴，user 要貼舊文章，一篇不合格就擋住全部發布（連只發照片也不行）」。agent 跑了真的 `astro build` 後改成：會讓建置失敗的（frontmatter／欄位型別、字型、`new Date()` 讀不了的日期、找不到的照片、`./a.jpg` 這種本機圖片）和規格說要擋的（空標題；找不到的照片，草稿也擋）停用發布鍵；建置會過的只提醒、照樣能發布（不認得的 `ink-`、不是 `2026-12-10T14:30+08:00` 形狀但讀得了的日期如 `2026/12/10`）。檢查還是掃全部文章（網站建置也是全部）。user 還沒回覆這個分界。
  - 計畫單元 6「實作完和上面寫的不一樣的地方」其他條（`frontData` 照 Astro 的 `toJS`、`App` 另一份 `usePostList`、`jump`、HTML `<img src="photo:…">` 也擋）。
  - 單元 5 的：「插入圖片」不開視窗、插入後結尾多留一個空行；表單的封面／文末印樣還是顯示 id 文字，沒放縮圖——user 要再改。
- 注意：
  - 跑 cargo 前 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`。只跑幾個 e2e 流程：`pnpm exec vite build --logLevel warn` 後 `node e2e/run-browser.ts --no-build <flow>`；暫時的審查流程用完刪掉。
  - e2e 的 `s.type` 是整個換掉（fill）。在尾端真的打字用 `el.setSelectionRange(el.value.length, el.value.length); document.execCommand("insertText", false, t)`。回到前景：`window.dispatchEvent(new Event("focus"))`。
  - 發布視窗的 e2e 用本機 bare repo（`addOrigin`），不要對真的 GitHub 發布、不要推 `content`。
  - 不要跑 `tsc -b`。`cargo fmt --check` 本來就不過。repo 是 public。
  - main 工作目錄的 `contact-sheet/HANDOFF.md` 是這份交接的未提交副本；`git pull` main 前先 `git checkout HANDOFF.md`。

## 2026-12-11 文章編輯器單元 6 實作時的紀錄（已 commit：`feat/posts-links` `894df11`，交給審查）
- 結果：做完、測試全過（數字見上面）。實作途中 side agent 轉來的提醒（檢查太嚴會卡住舊文章）處理成「擋下 vs 只提醒」，見上面「agent 決定」。下面是這個 session 開始時拿到的交接。
- 目標：實作文章編輯器單元 6 `posts-links`（照片編輯欄的「用在：〈文章〉」可跳轉、發布前檢查擋空標題／找不到的照片／壞 frontmatter／不認得的 `ink-`／`font:`、草稿提醒、`commitMessage` 分新增／更新／刪除文章）。計畫標「審查」：做完 commit、**不開 PR**，交給獨立審查 session。
- 現況：main 在 `b31a34c`（#37 單元 5 照片條合併），沒有開著的 worktree、PR 或分支。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（開 worktree 時帶過去一起提交，main 再 `git checkout HANDOFF.md`）。#37 CI 全過（mac、windows、e2e-app、site、deny）。最後一次本機全測（#37）：vitest 401、cargo lib 189（另 1 個 `--release`）、bridge 16；build、lint、clippy、deny 過；`pnpm e2e:browser` 20 個流程（`post-photo` 是新的）。
- 下一步：讀計畫 `contact-sheet/docs/plans/2026-12-10-post-editor.md`「資料形狀／前端」（`postUse.ts` 的 `mentions`／`usedIn`、`postCheck.ts` 的 `Problem`／`problems`）、「### 6. `posts-links`」（含審查重點：`problems()` 說沒問題的寫法真的 `cd site && npm run build` 不會失敗）、單元 5 底下「實作完和上面寫的不一樣的地方」（`photosOf(text)` 收整份文字、`inlinePhotos`），規格 `contact-sheet/docs/specs/2026-12-10-post-editor-design.md`「反目標」「欄位」；程式 `src/postUse.ts`（已有 `photosOf`、`inlinePhotos`）、`src-tauri/tests/fixtures/mentions.json`（`mentions` 共用案例）、`src-tauri/src/photo/store.rs` 的 `mentions`、`src/components/EditPanel.tsx`、`src/components/PublishDialog.tsx`、`src/hooks/usePublish.ts`、`src/commitMessage.ts`、`src/App.tsx`（`selectPost`、`postFilesChanged`）、`src/hooks/usePosts.ts`、`site/src/content.config.ts`（`font` enum）、`site/src/lib/rehype-photos.ts`（找不到照片時建置失敗）→ 開 worktree `contact-sheet/.claude/worktrees/posts-links`（分支 `feat/posts-links`）→ 先寫會紅的 vitest（`postCheck`、`usedIn` 讀共用案例、`commitMessage`）→ 實作 → e2e `post-publish`、`post-used` → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser` 全過（動到網站就 `cd site && npm run check`）→ 計畫單元 6 補「實作完和上面寫的不一樣的地方」、PLAN.md「目前進度」加一行 → commit（`git commit -F <檔>`，不 push、不開 PR）→ `/next-session --repo contact-sheet --task review --name "文章編輯器 單位6 審查"`（審查照 Home pstack「拷問改動」，報告寫 `contact-sheet/.decisions/audit-posts-links.md`）。
- 已定案（user，不要再問）：
  - 規格全部；單元 3 看過截圖後改的範圍（不做預覽、四種顏色、每篇一種字型、不插入照片以外的檔案）。
  - 單元 4 工具列、網站字型；單元 5 照片條：user 看過截圖說可以（2026-12-11）。
  - 新文章網址跟著日期（#35）。
- agent 決定、user 沒逐項確認：計畫單元 4、5「實作完和上面寫的不一樣的地方」（單元 5：「插入圖片」不開視窗、用照片條提示；插入後結尾多留一個空行；表單的封面／文末印樣還是顯示 id 文字，沒放縮圖——user 要再改）。
- 注意：
  - 跑 cargo 前 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`（共用 main 的快取）。e2e 要 bridge：`mkdir -p src-tauri/target/debug && ln -sf /Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target/debug/bridge src-tauri/target/debug/bridge`（沒動 `src-tauri/` 時可用；有動就自己 build），清 worktree 前刪。`pnpm exec vite build --logLevel warn` 後 `node e2e/run-browser.ts --no-build <flow>` 只跑一個流程。
  - 根目錄 node_modules 在 worktree 裡跑 `pnpm install --frozen-lockfile`（不要 symlink）；`site/` 也可以在 worktree 裡 `npm ci`（gitignored）。
  - 插入照片要能 ⌘Z：沿用 `usePostToolbar.ts` 的 `replaceIn`（`execCommand("insertText")` 只換有變的那段）。純函式在 LF 上做，寫回走 `withBody`。
  - e2e 的 `s.type` 是整個換掉（fill）。在尾端真的打字用 `el.setSelectionRange(el.value.length, el.value.length); document.execCommand("insertText", false, t)`。React 受控的 input／select 要設值：`Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v)` 再 `dispatchEvent(new Event("input"|"change", { bubbles: true }))`。輸入框裡按 Enter 要 `preventDefault`，不然焦點回到文字框時會多一個換行（單元 4 踩過）。
  - Windows CI 的 git 會 `autocrlf`：e2e 範例檔要原樣的放 `e2e/fixtures/posts/`（`.gitattributes` 已標 binary）。
  - 不要跑 `tsc -b`。元件裡不能寫 effect（`niwa/effects-in-hooks-dir`）。介面文字 `tr("中文")`，英文放 `src/locales/en.ts`；`tr` 的字串不能夾硬寫的全形括號，用 `{label}` 樣板。
  - commit 訊息用檔案（`git commit -F <檔>`）；pre-commit 跑 `pnpm check` 要幾分鐘，用 `run_in_background`。
  - `gh pr checks --watch` 在 checks 還沒註冊時會直接結束（先 `sleep 20`）；GitHub macOS runner 排不到就 `gh run rerun <id> --failed`。不要自己推 `content` 分支，也不要對真的 GitHub repo 跑發布。`cargo fmt --check` 本來就不過。repo 是 public。
  - e2e 換一個 repo 測：`await openRepo(makeRepo(...)); await reset();`（`post-photo` 的 1,000 張那段）。照片條格子 `.post-strip .strip-cell[data-id=…]`，假照片 `sixPhotos()` 不是照時間排的，期望順序要自己排。
  - 發布視窗的 e2e 用本機 bare repo（看 `e2e/flows/publish.ts`、`publish-blocked.ts`），不要對真的 GitHub 發布。

## 2026-12-11 文章編輯器單元 5 實作時的紀錄（已合：#37）
- 結果：單元 5 `posts-strip` 做完，截圖用 artifact 網頁給 user 看，user 說可以，#37 合。細節見計畫單元 5「不一樣的地方」和 PLAN.md。下面是這個 session 開始時拿到的交接。
- 目標：實作文章編輯器單元 5 `posts-strip`（照片條：插入照片、加到文末印樣、設為封面、「只看這篇用到的」；工具列的「插入圖片」按鈕），截圖給 user 看照片條的觀感，合進 main。
- 現況：main 在 `8f690dd`（#36 單元 4 工具列合併；#35 新文章網址跟著日期合併），沒有開著的 worktree、PR 或分支。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（開 worktree 時帶過去一起提交，main 再 `git checkout HANDOFF.md`）。#35、#36 CI 全過（mac、windows、e2e-app、site、deny）。最後一次本機全測（合 #35 後的工具列分支）：vitest 371、cargo lib 189（另 1 個 `--release`）、bridge 16；build、lint、clippy、deny 過；`pnpm e2e:browser` 19 個流程（`post-toolbar`、`post-date-slug` 是新的）；`cd site && npm run check` 過。
- 下一步：讀計畫 `contact-sheet/docs/plans/2026-12-10-post-editor.md`「資料形狀／前端」（`insertPhoto`、`photosOf`、`visibleRange`）、「### 5. `posts-strip`」、單元 4 底下「實作完和上面寫的不一樣的地方」（「插入圖片」按鈕留給單元 5、`execCommand` 改文字框才能 ⌘Z），規格 `contact-sheet/docs/specs/2026-12-10-post-editor-design.md`「照片條」；程式 `src/components/PostEditor.tsx`、`PostToolbar.tsx`、`src/hooks/usePostToolbar.ts`（`replaceIn`）、`src/postToolbar.ts`、`src/components/PostForm.tsx`（封面、文末印樣欄位）、格狀的虛擬捲動（`src/library.ts`）、`e2e/flows/many.ts` → 開 worktree `contact-sheet/.claude/worktrees/posts-strip`（分支 `feat/posts-strip`）→ 先寫會紅的 vitest → 實作 → e2e `post-photo` → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser` 全過 → 截圖給 user（等 user 看觀感）→ 計畫單元 5 補「實作完和上面寫的不一樣的地方」、PLAN.md「目前進度」加一行 → PR（`gh pr create --body-file`，附測試數字和 1,000 張切到文章模式的時間）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree → `/next-session --repo contact-sheet --task impl --name "文章編輯器 單位6 實作"`（單元 6 `posts-links`，計畫標「審查」：做完交審查，不開 PR）。
- 已定案（user，不要再問）：
  - 單元 5 照片條的樣子 user 看過截圖說可以（2026-12-11）。
  - 規格全部；單元 3 看過截圖後改的範圍（不做預覽、四種顏色、每篇一種字型、不插入照片以外的檔案）。
  - 單元 4 工具列和網站字型的樣子 user 看過截圖說可以（2026-12-11）。
  - 新文章網址跟著日期（user 2026-12-11 說要，#35 已合）：網址還是日期形狀、沒發布時，改日期到別天就換成那天（`src/postSlug.ts` 的 `followDate`）；自己取的網址、已發布、同一天只改時間都不換。
- agent 決定、user 沒逐項確認：計畫單元 4「實作完和上面寫的不一樣的地方」（app 字型選單只用文字、多行每行各自包、連結輸入列、`woff2-only` 外掛等）。
- 注意：
  - 跑 cargo 前 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`（共用 main 的快取）。e2e 要 bridge：`mkdir -p src-tauri/target/debug && ln -sf /Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target/debug/bridge src-tauri/target/debug/bridge`（沒動 `src-tauri/` 時可用；有動就自己 build），清 worktree 前刪。`pnpm exec vite build --logLevel warn` 後 `node e2e/run-browser.ts --no-build <flow>` 只跑一個流程。
  - 根目錄 node_modules 在 worktree 裡跑 `pnpm install --frozen-lockfile`（不要 symlink）；`site/` 也可以在 worktree 裡 `npm ci`（gitignored）。
  - 插入照片要能 ⌘Z：沿用 `usePostToolbar.ts` 的 `replaceIn`（`execCommand("insertText")` 只換有變的那段）。純函式在 LF 上做，寫回走 `withBody`。
  - e2e 的 `s.type` 是整個換掉（fill）。在尾端真的打字用 `el.setSelectionRange(el.value.length, el.value.length); document.execCommand("insertText", false, t)`。React 受控的 input／select 要設值：`Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, v)` 再 `dispatchEvent(new Event("input"|"change", { bubbles: true }))`。輸入框裡按 Enter 要 `preventDefault`，不然焦點回到文字框時會多一個換行（單元 4 踩過）。
  - Windows CI 的 git 會 `autocrlf`：e2e 範例檔要原樣的放 `e2e/fixtures/posts/`（`.gitattributes` 已標 binary）。
  - 不要跑 `tsc -b`。元件裡不能寫 effect（`niwa/effects-in-hooks-dir`）。介面文字 `tr("中文")`，英文放 `src/locales/en.ts`；`tr` 的字串不能夾硬寫的全形括號，用 `{label}` 樣板。
  - commit 訊息用檔案（`git commit -F <檔>`）；pre-commit 跑 `pnpm check` 要幾分鐘，用 `run_in_background`。
  - `gh pr checks --watch` 在 checks 還沒註冊時會直接結束（先 `sleep 20`）；GitHub macOS runner 排不到就 `gh run rerun <id> --failed`。不要自己推 `content` 分支，也不要對真的 GitHub repo 跑發布。`cargo fmt --check` 本來就不過。repo 是 public。

## 2026-12-11 文章編輯器單元 4 實作＋網址跟著日期時的紀錄（已合：#35、#36）
- 結果：單元 4 `posts-toolbar` 做完，截圖用 artifact 網頁給 user 看，user 說可以。收尾問的「新文章網址跟著日期」user 說要、先做，另開 #35（`followDate`，e2e `post-date-slug`）先合，工具列分支 merge main（沒衝突）後 #36 合。細節見計畫單元 4「不一樣的地方」和 PLAN.md。下面是這個 session 開始時拿到的交接。
- 目標：實作文章編輯器單元 4 `posts-toolbar`（文字框上的工具列、四種顏色、每篇一種字型；app＋網站同一個 PR），截圖給 user 看工具列的觀感，合進 main。
- 現況：main 在 `da981e3`（#34 單元 3 合併，含修審查和非 UTF-8 直接轉），沒有開著的 worktree、PR 或分支。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（開 worktree 時帶過去一起提交，main 再 `git checkout HANDOFF.md`）。#34 CI 全過（mac、windows、e2e-app、site、deny）。最後一次本機全測：vitest 312、cargo lib 189（另 1 個 `--release`）、bridge 16；build、lint、clippy、deny 全過；`pnpm e2e:browser` 17 個流程全過。
- 下一步：讀計畫 `contact-sheet/docs/plans/2026-12-10-post-editor.md`「### 2026-12-10 看過單元 3 截圖後改的範圍」（顏色、字型的做法比較）、「### 4. `posts-toolbar`」、單元 3 底下「實作完和上面寫的不一樣的地方」，規格 `contact-sheet/docs/specs/2026-12-10-post-editor-design.md`「工具列」「顏色」「字型」；程式 `src/components/PostEditor.tsx`、`PostForm.tsx`、`src/postEdit.ts`（`withBody` 照原檔換行寫回）、`src/postFile.ts`（`Fields` 固定順序）、`site/src/content.config.ts`、`site/src/styles/global.css`、`site/src/pages/posts/[...slug].astro` → 開 worktree `contact-sheet/.claude/worktrees/posts-toolbar`（分支 `feat/posts-toolbar`）→ 先寫會紅的 vitest（`postToolbar.ts`、`font` 讀寫）→ 實作 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser`、`cd site && npm run check` 全過 → 截圖給 user（等 user 看觀感）→ 計畫單元 4 補「實作完和上面寫的不一樣的地方」、PLAN.md「目前進度」加一行 → PR（`gh pr create --body-file`，附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree → `/next-session --repo contact-sheet --task impl --name "文章編輯器 單位5 實作"`（單元 5 `posts-strip`；單元 4 計畫沒標審查）。
- 已定案（user，不要再問）：
  - 規格全部；單元 3 看過截圖後改的範圍（工具列按鈕、**不做預覽**、顏色只有橘紅／琥珀黃／綠／淡灰、每篇一種字型：預設／思源宋體／霞鶩文楷／芫荽，字型檔跟網站一起部署、不插入照片以外的檔案）。
  - 非 UTF-8 的文章直接轉（user 2026-12-10：「不是 UTF-8，就轉啊」）：已做在 #34。`unreadable` 沒有按鈕的問題因此幾乎不會發生（只剩沒權限），不用再問。
- 還沒問 user（收尾時一起問，不要開頭問）：user 有舊文章要貼上。表單的「日期時間」可以改成過去的日期（已經能用），但新文章的網址預設是「今天」，改日期不會跟著改網址，要手動改網址欄。要不要改成「還沒建檔／還沒發布的新文章，網址跟著日期走」？user 說要就另開一個小 PR（`usePosts.create`／`PostForm` 的日期 onChange）。
- agent 決定、user 沒逐項確認：計畫單元 3「實作完和上面寫的不一樣的地方」（含修審查：點開文章先開再重讀、`pending_changes` 只跑 `git status`、`chardetng` 頂級網域提示 `tw`、LF／CRLF 混著的檔不轉）；顏色存成 `<span class="ink-…">`、字型用 `@fontsource` 只放 400／700。
- 注意：
  - 跑 cargo 前 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`（共用 main 的快取，不用冷編譯）。e2e 要 bridge：`mkdir -p src-tauri/target/debug && ln -sf /Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target/debug/bridge src-tauri/target/debug/bridge`；改了 Rust 就 `cargo build --manifest-path src-tauri/Cargo.toml --features bridge` 重編。只跑幾個流程：`pnpm exec vite build --logLevel warn && node e2e/run-browser.ts --no-build <flow>`。
  - e2e 的 `s.type` 是整個換掉（fill）。在尾端真的打字用 `el.setSelectionRange(el.value.length, el.value.length); document.execCommand("insertText", false, t)`；工具列要測選取，用 `el.setSelectionRange(a, b)` 再按按鈕。
  - 文字框的 `value` 一律是 LF（瀏覽器正規化），寫回走 `withBody`，它會照原檔換行轉回 CRLF。工具列的純函式在 LF 上做就好，不用自己處理 CRLF（計畫寫的「CRLF 照樣用 `\r\n`」由 `withBody` 負責，實作時確認並寫進「不一樣的地方」）。
  - Windows CI 的 git 會 `autocrlf`：e2e 範例檔要原樣的放 `e2e/fixtures/posts/`（`.gitattributes` 已標 binary），別處的要自己加。
  - 用 `pgrep -f` 等背景程序時，pattern 會比對到等待迴圈自己的指令列，變成永遠等；用 PID（`kill -0`）或 `run_in_background` 的通知。
  - worktree 沒有 `site/node_modules`：`ln -s ../../../../site/node_modules site/node_modules`，commit 前刪。不要跑 `tsc -b`。元件裡不能寫 effect（`niwa/effects-in-hooks-dir`）。
  - `gh pr checks --watch` 在 checks 還沒註冊時會直接結束；GitHub macOS runner 排不到就 `gh run rerun <id> --failed`。不要自己推 `content` 分支，也不要對真的 GitHub repo 跑發布。`cargo fmt --check` 本來就不過。repo 是 public。

## 2026-12-10 文章編輯器單位 3 修審查時的紀錄（已合：#34；4 條全修＋非 UTF-8 直接轉，見計畫單位 3）
- 結果：4 條發現每條先寫會紅的測試（vitest `postEdit`、e2e `post-outside` 在舊程式上逐條紅）再修；user 中途說「不是 UTF-8，就轉啊」，後端改成猜編碼解開（`encoding_rs`＋`chardetng`），改了字存成 UTF-8。下面是這個 session 開始時拿到的交接。
- 目標：修文章編輯器單位 3 `posts-editor` 的審查發現，合進 main。報告 `contact-sheet/.decisions/audit-posts-editor.md`（gitignored）。照 Home `.claude/skills/pstack/SKILL.md`「新的實作 session 收到報告後」逐條判斷：成立的先寫會紅的測試（vitest 或 e2e 流程）再修；不修的寫明理由進計畫單位 3「實作完和上面寫的不一樣的地方」。
- 現況：worktree `contact-sheet/.claude/worktrees/posts-editor`，分支 `feat/posts-editor`（沒 push、沒開 PR），實作 `7c9e157`＋交接 `68ee5af`，從 main `844f51b` 長出來。沒有沒提交的改動（審查沒改程式；暫時的 e2e 流程和 symlink 都刪了）。上次本機全測：vitest 304、cargo lib 187（另 1 個 `--release`）、bridge 16；build、lint、clippy、deny 全過；`pnpm e2e:browser` 16 個流程全過。
- 四條發現（細節和重現步驟在報告）：
  1. （中）在格狀／單張時外面改了文章，回 app 再點開那篇，文字框是舊內容（`usePosts.choose` 用列表快取開檔，`focus` 只在文章模式、而且目前這篇 `clean` 時才 `refresh`）；接著打字進衝突，選「用 app 裡的版本」就蓋掉外面寫的。方向：開文章時重讀，或切進文章模式／`focus` 時不管目前狀態都更新列表（只有目前這篇照 `canReload` 規則）。
  2. （中低）CRLF 文章改一個字，內文每行 CRLF → LF（`<textarea>` 會把 `\r\n` 正規化）。frontmatter／BOM 正常。方向：`bodyOf` 記下原本換行，`withBody` 寫回時照原檔換行（內文原本全是 CRLF 才轉回）。vitest 測得到。
  3. （低）改了又改回原樣，待發布數停在 1（`App.tsx` `postFilesChanged` 只在路徑不在 `pending` 時重讀）。
  4. （很低）新文章網址被外面先建、`-2` 也被佔時變成 `-2-2`（`failedOn` 的 `Exists` 拿目前的 slug 當基底）。
  - 附註（設計，不是 bug，不用修，收尾時順帶問 user）：`unreadable` 狀態沒有任何按鈕，不能切篇也不能開新文章，只能切模式或重開 app。
- 下一步：修 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser` 全過 → 計畫 `contact-sheet/docs/plans/2026-12-10-post-editor.md` 單位 3「不一樣的地方」補修審查、PLAN.md「目前進度」加單位 3 一行（附審查結果）→ commit（`git commit -F <檔>`）→ merge main → push → PR（`gh pr create --body-file`，附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree → `/next-session --repo contact-sheet --task impl --name "文章編輯器 單位4 實作"`（單元 4 `posts-toolbar`）。
- 已定案（user 2026-12-10，不要再問）：
  - 規格全部（`contact-sheet/docs/specs/2026-12-10-post-editor-design.md`）。「已發布」＝`origin/main` 有檔。
  - **user 看過單元 3 截圖後改範圍**：「用 Markdown 寫太工程化」。保留 Markdown 文字框，上面加工具列（粗體、斜體、刪除線、標題大中、清單、編號、引言、行內程式碼、分隔線、連結、插入圖片）；**不做預覽**；顏色只有四種（橘紅、琥珀黃、綠、淡灰）；每篇選一種字型（預設、思源宋體、霞鶩文楷、芫荽），字型檔跟網站一起部署；不插入照片以外的檔案。規格和計畫已改（單元 4 `posts-toolbar`、5 `posts-strip`、6 `posts-links`）。這次不做。
- agent 決定、user 沒逐項確認：計畫單元 3「實作完和上面寫的不一樣的地方」（`unreadable`／`gone` 狀態、衝突時不讓切篇、`Posts` 一直掛著、改網址按鈕、`Exists` 換 `-2`）；顏色存成 `<span class="ink-…">`、字型用 `@fontsource` 只放 400／700。
- 注意：
  - **e2e 環境**：worktree 已經有一個真的 `src-tauri/target/` 資料夾（裡面沒有 bridge）。審查時的做法：`ln -s /Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target/debug/bridge src-tauri/target/debug/bridge`，`pnpm exec vite build --logLevel warn` 後 `node e2e/run-browser.ts --no-build <flow>`（這個分支沒動 `src-tauri/`，main 的 bridge 可用）。用完刪 symlink。跑 cargo 前 `export CARGO_TARGET_DIR=/Users/zuexx/Documents/labs/ai-projects/contact-sheet/src-tauri/target`。
  - e2e 的 `s.type` 是整個換掉（fill）。要在尾端「真的打字」用 `el.setSelectionRange(el.value.length, el.value.length); document.execCommand("insertText", false, t)`。回到前景：`window.dispatchEvent(new Event("focus"))`。
  - worktree 沒有 `site/node_modules`：`ln -s ../../../../site/node_modules site/node_modules`，commit 前刪。
  - 不要跑 `tsc -b`（會留 `*.tsbuildinfo` 等）。用 `pnpm build`。元件裡不能寫 effect（`niwa/effects-in-hooks-dir`）。
  - `gh pr checks --watch` 在 checks 還沒註冊時會直接結束，開 PR 後等一下再 watch。GitHub macOS runner 排不到就 `gh run rerun <id> --failed`。
  - 不要自己推 `content` 分支，也不要對真的 GitHub repo 跑發布。`cargo fmt --check` 本來就不過。repo 是 public。
  - main 工作目錄的 `contact-sheet/HANDOFF.md` 是這份交接的未提交副本：把它複製進 worktree 一起提交，`git pull` main 前先 `git checkout HANDOFF.md`。

## 2026-12-10 文章編輯器單位 3 審查時的紀錄（4 條發現，見 `.decisions/audit-posts-editor.md`）
- 目標：獨立審查 `feat/posts-editor` `7c9e157`，只報不改。用 `pnpm e2e:browser` 暫時流程（`zz-audit-a`～`d`，已刪）在暫存 git repo 實跑。沒中的懷疑（0.5 秒內切走、佇列用舊 version、`unreadable`／`gone`、改網址衝突、鍵盤）寫在報告「捨棄的懷疑」。

## 2026-12-10 文章編輯器單位 3 實作時的紀錄（已 commit：`feat/posts-editor` `7c9e157`，交給審查）
- 目標：實作單元 3 `posts-editor`，截圖給 user 看觀感。結果：做完、測試全過；user 看了截圖改範圍（見上面「已定案」）。截圖用 `pnpm e2e:browser` 的 `e2e/out-browser/post-*/`。
- 注意：單元 2 新增的 `PostError::Unreadable`、`save_post` 遇到外面刪檔回 `NotFound`，單元 3 已處理（`unreadable`／`gone` 狀態）。前端 `isSlug` 的 `MAX_SLUG_LENGTH = 200` 和後端一致。

## 2026-12-10 文章編輯器單位 2 修審查時的紀錄（已合：#33）
- 目標：修 `posts-store` 審查 6 條，合進 main。結果：6 條全修＋Windows `:`／裝置名，每條先寫會紅的測試，再用審查的 bridge 腳本（`.decisions/audit-posts-store-probe/`）重跑確認。細節見計畫單位 2「實作完和上面寫的不一樣的地方」和 PLAN.md。
- 注意：審查腳本用 `python3 -I` 跑會找不到 `drive`（`-I` 不加腳本資料夾），要在腳本資料夾裡用 `python3 e1.py`。

## 2026-12-10 文章編輯器單位 2 審查時的紀錄（6 條發現，見 `.decisions/audit-posts-store.md`）
- 目標：獨立審查 `feat/posts-store` `34dc5eb`，只報不改。用重編的 `bridge` 在暫存 git repo（含 bare origin）實跑。結果見上面「下一個 session」。

## 2026-12-10 文章編輯器單位 2 實作時的紀錄（已 commit：`feat/posts-store` `34dc5eb`，交給審查）
- 目標：實作文章編輯器單位 2 `posts-store`（後端：`src-tauri/src/posts.rs` 列出／建立／存（SHA-256 版本比對外部修改）／改名（已發布鎖住）／刪除文章，5 個指令＋`site_info`），做完交給獨立審查（計畫標「審查」）。
- 現況：main 在 `15d6773`（#31 單位 1 合併），沒有開著的 worktree、PR 或分支。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（開 worktree 時帶過去一起提交，main 再 `git checkout HANDOFF.md`）。#31 CI 全過。最後一次本機全測（#31）：vitest 275、cargo lib 150（另 1 個 `--release`）、bridge 15、bridge bin 7、bindings 1、panic_log 1；build、lint、clippy、deny 全過；`cd site && npm run check`（node:test 25）過；`pnpm e2e:browser` 12 個流程全過。
- 下一步：讀計畫 `contact-sheet/docs/plans/2026-12-10-post-editor.md`（「做法比較」的外部修改／新文章建檔／「用在」、「資料形狀／後端」、「### 2. `posts-store`」、單位 1 底下「實作完和上面寫的不一樣的地方」）、`contact-sheet/src-tauri/src/photo/store.rs`（`one_writer`、`mentions`、`clean_leftovers`、`commit_photo_with` 的失敗注入、`posts_dir`）、`src-tauri/src/publish.rs`（git 呼叫方式）、`src-tauri/src/progress.rs`（`site_url`）、`src-tauri/src/commands.rs`（`ActiveRepo`）、`src-tauri/tests/bridge.rs` → 開 worktree `contact-sheet/.claude/worktrees/posts-store`（分支 `feat/posts-store`）→ 先寫會紅的 Rust 測試（計畫單位 2 列的每一條）→ 實作 → `pnpm bindings` → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser` 全過 → 計畫單位 2 底下補「實作完和上面寫的不一樣的地方」、PLAN.md「目前進度」加一行 → commit（不開 PR）→ `/next-session --repo contact-sheet --task review --name "文章編輯器 單位2 審查"`（審查 session 照 Home pstack「拷問改動」，報告寫 `contact-sheet/.decisions/audit-posts-store.md`）。
- 已定案（user 2026-12-10，不要再問）：規格全部（見下面「寫計畫時的紀錄」的已定案）。
- agent 決定、user 沒逐項確認：計畫「和規格不一樣、agent 決定的地方」六條；計畫單位 1「實作完和上面寫的不一樣的地方」（`writeRaw` 拆出來、錯誤是型別 `FrontError`、日期沒改沿用原節點、`newPost` 內文是 `"\n"` 等）。
- 注意：
  - `mentions` 共用案例放 `src-tauri/tests/fixtures/mentions.json`，單位 5 的前端 `postUse.ts` 也會讀它；格式要讓 vitest 好讀（JSON 陣列，每筆 text、id、expected）。
  - 寫入一律拿 `store` 的同一把鎖（`one_writer()` 改 `pub(crate)`）；std Mutex 不能重入，已經拿鎖的函式裡不要再呼叫會拿鎖的函式。
  - 暫存檔 `posts/.tmp-<name>.part`（不是 `.md`），`.gitignore` 加 `site/src/content/posts/.tmp-*`。
  - 只在 unix 才跑的測試（唯讀資料夾），輔助函式也要 `#[cfg(unix)]`，不然 Windows clippy 報 dead code。
  - 新 worktree 第一次 cargo 編譯約 7–10 分鐘（這次 `pnpm test:rust`＋clippy 7 分半），用 `run_in_background`。commit 訊息用檔案（`git commit -F <檔>`）。pre-commit 會再跑 `pnpm check`。
  - worktree 沒有 `site/node_modules`：`ln -s ../../../../site/node_modules site/node_modules`，commit 前刪。
  - `gh pr checks --watch` 在 checks 還沒註冊時會直接結束，開 PR 後等一下再 watch。
  - 不要自己推 `content` 分支，也不要對真的 GitHub repo 跑發布。GitHub macOS runner 排不到就 `gh run rerun <id> --failed`。`cargo fmt --check` 本來就不過。repo 是 public。

## 2026-12-10 文章編輯器單位 1 實作時的紀錄（已合：#31）
- 目標：實作文章編輯器單位 1 `post-format`（frontmatter 讀寫、日期帶時區、網址規則；網站文章日期改用 `site.json` 的 `Asia/Taipei` 格式化），app 和網站同一個 PR，合進 main。
- 現況：main 在 `3170a76`（#30 計畫合併），沒有開著的 worktree、PR 或分支。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（開 worktree 時帶過去一起提交，main 再 `git checkout HANDOFF.md`）。#30 的 CI（changes、deny、site、e2e-app、test mac／windows）全過。最後一次本機全測見下面 #22 那段（vitest 171、cargo lib 150 等）。
- 下一步：讀計畫 `contact-sheet/docs/plans/2026-12-10-post-editor.md`（「已實測的前提」「做法比較」「資料形狀／前端」的 `postFile.ts`／`postDate.ts`／`postSlug.ts`、「### 1. `post-format`」「和規格不一樣、agent 決定的地方」）和規格 `contact-sheet/docs/specs/2026-12-10-post-editor-design.md` → 開 worktree `contact-sheet/.claude/worktrees/post-format`（分支 `feat/post-format`）→ 先寫會紅的 vitest／`node:test` → 實作 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser`、`cd site && npm run check` 全過 → 計畫單位 1 底下補「實作完和上面寫的不一樣的地方」、PLAN.md「目前進度」加一行 → PR（`gh pr create --body-file`，附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree → `/next-session --repo contact-sheet --task impl --name "文章編輯器 單位2 實作"`（單位 1 不需要獨立審查）。
- 已定案（user 2026-12-10，不要再問）：規格全部（見下面「寫計畫時的紀錄」的已定案）。
- agent 決定、user 沒逐項確認：計畫「和規格不一樣、agent 決定的地方」六條（插入照片放在行尾之後、網站不放測試文章改用 `node:test` 走 Astro 的 `parseFrontmatter`、只改內文時 frontmatter 原樣寫回、原始 HTML 預覽不畫、`commitMessage` 分新增／更新／刪除文章、後端也擋已發布文章改網址）。user 有異議就照 user 的改計畫。
- 注意：
  - Astro 7 用 `yaml` 套件解析 frontmatter：`parseDocument(src, { customTags: ["timestamp"], merge: true, schema: "core" })`（`site/node_modules/@astrojs/internal-helpers/dist/yaml.js`）。app 根目錄加 `yaml` 時版本對齊 `site/package-lock.json`（目前 2.9.1）。`2026-12-10T14:30+08:00`（沒有秒）在 Astro 是字串、`2026-12-05` 是 `Date`，`z.coerce.date()` 兩種都吃。
  - `site/docs/post-template.md` 還是舊的 id 格式（不是 UUID），這個單位一起改。
  - `stampDate` 要測不同時區（`TZ`），vitest 怎麼切時區實作時挑能動的方法，寫進「不一樣的地方」。
  - 新 worktree 第一次 commit 時 pre-commit 冷編譯約 6–10 分鐘，commit 用 `run_in_background`。commit 訊息用檔案（`git commit -F <檔>`）。
  - worktree 沒有 `site/node_modules`：`ln -s ../../../../site/node_modules site/node_modules`，commit 前刪。
  - `gh pr checks --watch` 在 checks 還沒註冊時會直接結束（印「no checks reported」），開 PR 後等一下再 watch。
  - 不要自己推 `content` 分支，也不要對真的 GitHub repo 跑發布。GitHub macOS runner 排不到就 `gh run rerun <id> --failed`。`cargo fmt --check` 本來就不過。repo 是 public。

## 2026-12-10 寫文章編輯器計畫時的紀錄（已合：#30）
- 目標：照規格 `contact-sheet/docs/specs/2026-12-10-post-editor-design.md` 寫 app 內文章編輯器的實作計畫，放 `contact-sheet/docs/plans/2026-12-10-post-editor.md`，拆成一個單位一個 PR（格式照 `contact-sheet/docs/plans/2026-12-09-app-v1.md`：資料形狀、每個單位的範圍／測試／要不要獨立審查、「實作完和上面寫的不一樣的地方」）。計畫寫完開 PR 合併，再交給實作 session。
- 現況：main 在 `ce229d4`（#29 合併），沒有開著的 worktree、PR 或分支。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（開 worktree 時帶過去一起提交，main 再 `git checkout HANDOFF.md`）。
  - #22（`fix/import-ux`）：匯入視窗新照片顯示 EXIF 內嵌縮圖（指令 `import_thumbnail`）、後端送 `ImportEvent::Started` 顯示「處理中…」轉圈、新照片可略過；`src-tauri/Cargo.toml` 加 `[profile.dev] opt-level = 1`＋`[profile.dev.package."*"] opt-level = 3`（dev 版 24MP 照片 35 秒 → 0.9 秒；第一次全部重編約 10–11 分鐘，之後有快取）。tauri-template #27 同步。#25 補回 PLAN.md 的「## 待辦」標題。#29 規格。
  - 別的 session 同時合了 #27（`photos/fireflies`，照片內容）、#28（`feat/photo-layout`：單張照片頁文字位置依 id 輪換，`site/src/lib/placement.ts`）。
  - 最後一次本機全測（#22）：vitest 171、cargo lib 150（另 1 個 `--release`）、bridge 15、bridge bin 7、bindings 1、panic_log 1；build、lint、clippy、deny 全過；`pnpm e2e:browser` 12 個流程全過（`many` 585 ms）。
- 下一步：讀規格、PLAN.md、`site/src/content.config.ts`、`site/src/lib/posts.ts`、`site/src/lib/rehype-photos.ts`、`site/src/pages/posts/[...slug].astro`、`site/src/pages/index.astro`、`site/src/pages/rss.xml.ts`、app 的 `src/App.tsx`、`src/library.ts`、`src/components/EditPanel.tsx`、`src/removal.ts`、`src-tauri/src/photo/store.rs`（`posts_dir`、`posts_using`、原子寫入）、`src-tauri/src/publish.rs`（`pending`、`CONTENT_PATHS`、發布視窗資料）→ 寫計畫（先列資料形狀和做法比較，例如 Markdown 預覽用哪個 JS 套件、frontmatter 用哪個 YAML 套件／Rust 還是前端解析、外部修改用內容雜湊還是 mtime）→ 開 worktree `contact-sheet/.claude/worktrees/post-editor-plan`（分支 `docs/post-editor-plan`）→ PR → CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree → `/next-session --repo contact-sheet --task impl --name "文章編輯器 單位1 實作"`。
- 已定案（user 2026-12-10，不要再問）：規格全部。重點：工具列第三個模式「文章」；表單＋純 Markdown＋中等程度預覽（網站字型寬度、照片 960 全寬、alt 當說明、文末印樣、找不到的照片紅字，不做參數列）；網址預設日期（重複加 `-2`）、只接受 `a-z0-9-`、發布後（`origin/main` 有檔）鎖住；新文章打第一個字才建檔、預設草稿；自動存 0.5 秒、寫檔前偵測外部修改並讓 user 選版本；frontmatter 固定順序、保留未知欄位、內文不動、YAML 註解不保留；照片條全部照片＋「只看這篇用到的」、點一下插入自成一段的 `![](photo:<id>)`（說明留空）、加到文末印樣、設為封面；照片編輯欄「用在：〈文章〉」可跳轉；刪除文章確認後刪檔；草稿照常 push、發布視窗提醒 GitHub 看得到；發布前擋空標題和找不到的照片；**日期帶時區**（`2026-12-10T14:30+08:00`，取電腦時區），網站文章日期改用 `site/src/data/site.json` 的 `Asia/Taipei` 格式化（照片的 `fmtDate` 不動），app 和網站同一個 PR。關於頁編輯先不做（PLAN.md 待辦）。
- 注意：
  - 新 worktree 第一次 commit 時 pre-commit 會冷編譯約 10 分鐘（dev profile 最佳化依賴）。可以先 `cargo build --manifest-path src-tauri/Cargo.toml --features bridge` 暖機，或用 `run_in_background`。
  - commit 訊息用檔案（`git commit -F <檔>`），不要把 heredoc 和 `gh pr create --body "多行"` 混在同一條指令（這次因此 commit 訊息變空、白跑一次）。
  - main 可能被別的 session（照片、網站版面）推進；開 PR 前 merge main，PLAN.md「目前進度」衝突時兩邊的行都留。
  - worktree 沒有 `site/node_modules`：`ln -s ../../../../site/node_modules site/node_modules`，commit 前刪。
  - 不要自己推 `content` 分支，也不要對真的 GitHub repo 跑發布。GitHub macOS runner 排不到就 `gh run rerun <id> --failed`。`cargo fmt --check` 本來就不過。repo 是 public。

## 2026-12-10 匯入修正＋文章編輯器 grill-me 時的紀錄（已合：#22、#25、#29；tauri-template #27）
- 目標：修匯入視窗三個問題＋dev 版圖片處理太慢，一個 PR（PLAN.md「待辦」最後兩條）。做完合併後，用 `/grill-me` 問 app 內的文章編輯器（見「已定案」），不要在這個 PR 做編輯器。
- 現況：main 在 `d1bee84`（#21 合併），沒有開著的 worktree、PR 或分支，main 工作目錄乾淨。第一次發布完成（#19），網站自動部署正常（#20、#21 合併後都自己上線，約 40 秒）。最後一次本機全測見下面舊段落（#18）；#20 加了 1 個 Rust 測試 `publish_tests::content_only_pull_requests_skip_the_test_workflow`。
- 下一步：開 worktree `contact-sheet/.claude/worktrees/import-ux`（分支 `fix/import-ux`）→ 先寫會紅的測試 → 修下面四件 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny`、`pnpm e2e:browser` 全過 → 更新 PLAN.md（進度加一行、待辦刪掉這兩條）→ PR（`gh pr create` 附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree → 開始 grill-me。
  1. 新照片沒有小圖：`src/components/ImportDialog.tsx` 的 `Review` 只有 `Duplicate` 列用 `usePhotoImage` 顯示網站上的圖，`New` 是空的 `row-thumb`。改成讀原圖 JPEG 內嵌的 EXIF 縮圖（`kamadak-exif` 讀 IFD1 的 JPEGInterchangeFormat／Length，或 `scan` 時一起回傳），不要解碼原圖（24MP 很慢）。沒有內嵌縮圖的維持空格。原圖只讀（外接硬碟、中文路徑：user 這次是 `/Volumes/Dockcase/Lightroom Export/蘆竹-海湖-義芳化學工廠/`）。
  2. 處理中像當掉：`Progress` 只在 `ImportEvent` Done／Failed 時更新，沒做完的顯示「… 檔名」不會動。正在處理的要看得出在動（例如「處理中…」＋動畫，或後端多送開始事件）。另外 user 選完檔案到確認視窗出現之間也覺得沒反應：`useImport.pick` 在 `scanImport` 期間有 `scanning` 狀態（「讀取 {source}…」），確認它真的有顯示。
  3. 新照片不能取消勾選：`Review` 只有 `Duplicate` 有略過／取代；`New` 要能勾掉（`importPlan.ts` 的 `defaultChoices`／`jobsFor`／`importButton` 要跟著改，有 vitest）。選資料夾時才不會只能全收。
  4. dev 版很慢：`src-tauri/Cargo.toml` 加 `[profile.dev.package."*"] opt-level = 3`；同步 `tauri-template`（Home 的 `./tauri-template`，另開 PR）。
- 已定案（user 2026-12-10，不要再問）：
  - 先做匯入這三個＋dev profile，再做編輯器。
  - 文章編輯器做精簡版：frontmatter 做成表單（標題、日期、摘要、封面、`photos:`、草稿），內文是純 Markdown 文字框，照片條點一下在游標插入 `![](photo:<id>)`，近似預覽（照片顯示成圖），存進 `site/src/content/posts/`，沿用現有發布鍵。不做所見即所得、不在 app 裡跑 Astro。細節（預覽多像網站、刪文章、照片被哪些文章用到、草稿標示）留給 grill-me 問。
  - 首頁 Sheet 只列文章是設計，不改。網站照片最大 2048 px，要不要加大圖 user 還沒決定，不要主動做。
  - 舊段落的已定案都還有效（UUID、「已經匯入過」的比對規則、960、e2e `many` 超時就重跑、規格全部、畫面照 `design/app-main.html` 等）。
- 注意：
  - Cloudflare：Build watch paths 的 Include 一定要是 `*`，空的會讓自動部署永遠 queued（12-09 到 12-10 踩過，見 `site/README.md`「部署」）。wrangler 已登出，不要自己 `wrangler login`（權限太大）；真的要查就請 user 開只有 Pages 權限的 token。
  - 不要自己推 `content` 分支，也不要對真的 GitHub repo 跑發布。
  - user 開 app 用 `pnpm tauri dev`（dev 版），所以第 4 件會直接影響 user 的體感。
  - worktree 沒有 `site/node_modules`：`ln -s ../../../../site/node_modules site/node_modules`，commit 前刪。pre-commit 會跑 `pnpm check`（build、lint、vitest、clippy），commit 要幾分鐘。
  - GitHub macOS runner 排不到就 `gh run rerun <id> --failed`。`cargo fmt --check` 本來就不過。repo 是 public。

## 2026-12-10 第一次發布後修部署、紅叉時的紀錄（已合：#20、#21）
- 目標：修第一次發布發現的問題（PLAN.md「待辦」最後四條）。建議順序：(1) 匯入視窗：新照片小圖、處理中提示、新照片可取消勾選 (2) dev profile 最佳化依賴（同步 tauri-template）。Cloudflare 自動部署已修好（watch paths include 空的，改成 `*`）。
- 現況：第一次發布完成（PR #19 合併 `e465dac`，網站 `/version.txt` 對、3 張 960.webp 乾淨），結果寫在 PLAN.md「目前進度」（PR：`docs/first-publish`）。
  - Cloudflare：從 GitHub 觸發的部署從 12-09 21:10 起全部卡 queued，API／dashboard 手動觸發就會建好。12-10 早上用 wrangler 取消了 32 個卡住的，之後已登出（不要再 `wrangler login`，權限太大；要查就請 user 開只有 Pages 權限的 token）。專案設定：watch paths 空、Preview none、root `site`。
  - 紅叉已修（`docs/first-publish`）：`test.yml` 的 `pull_request` 加 `paths-ignore` 三個內容資料夾。
  - 匯入：只有 Duplicate 列有小圖（`ImportDialog.tsx`），新照片是空格；進度只在整張完成時更新；Review 只有 Duplicate 有略過／取代。
- 已定案（不要再問）：見下面舊段落。首頁 Sheet 只列文章是設計，不用改。
- 注意：不要自己推 `content`；`cargo fmt --check` 本來就不過；worktree 的 `site/node_modules` 用 symlink，commit 前刪。

## 2026-12-10 第一次發布時的紀錄（已完成，見上面）
- 目標：user 第一次真的發布。陪 user 做、驗結果，出問題就用 `/diagnosing-bugs` 修。不用等 user 的工作都做完了，app 第一版＋UUID＋960 都在 main。
- 現況：main 在 `158da62`（#18 合併），沒有開著的 worktree、PR 或分支，CI 全綠。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交。最後一次本機全測（#18）：vitest 168、cargo lib 143（另 1 個 `--release`）、bridge 15、bridge bin 7、bindings 1、panic_log 1，`cd site && npm run check`（node:test 13）、`pnpm e2e:browser` 12 個流程全過。
  - #17：照片 id 改隨機 UUID v4；「已經匯入過」比對 JSON 的 `taken`、`file`（不分大小寫）、`make`、`model`；取代沿用舊 id、保留 title／caption；匯入視窗顯示檔名。和計畫不一樣的地方寫在 `contact-sheet/docs/plans/2026-12-10-uuid-and-960.md` 單位 1 底下。
  - #18：app 產 640／960／1280／2048；網站首頁和機身頁格子的 `srcset` 最大到 960（`site/src/lib/grid.ts`）。只加 960 沒用（3 倍手機照樣挑 1280），封頂才有效。手機首頁 LCP 3.97 → 1.77 秒、機身頁 2.17 → 1.62 秒；桌機 LCP 不變、下載變少；文章和單張照片頁不動。紀錄 `contact-sheet/docs/measurements/2026-12-10-site-and-image-quality.md`「加 960 px」。
- 下一步：開頭就跟 user 說可以發布了，列出步驟：用 app 匯入一張照片 → 發布 → 驗 CI、auto-merge、`https://zuexx.pages.dev/version.txt` 有那個 commit、狀態列走到「已上線」、`https://zuexx.pages.dev/photos/<id>/960.webp` 下載下來沒有 metadata（`webpIsClean` 或 exiftool）。結果寫進 PLAN.md「目前進度」（另開分支、PR）。
- 已定案（user 2026-12-10，不要再問）：id 用隨機 UUID v4；「已經匯入過」＝`taken`、`file`、`make`、`model` 一樣，不算雜湊；加 960 px（不是手機格子改 640）；e2e `many` 在 CI 超時就重跑。2026-12-09 的：規格全部；畫面照 `design/app-main.html`；相機表在 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- agent 決定、user 沒逐項確認：格子 `srcset` 封頂在 960（3 倍手機格子密度 3.28 → 2.46 倍；這樣 user 選的「手機格子用 960」才真的發生）；`ImportJob` 不帶 id，`run` 自己查表決定；Replace 遇到沒匯入過的照片當新照片匯入。
- 注意：
  - **不要自己推 `content` 分支**，也不要對真的 GitHub repo 跑發布，發布由 user 按。
  - GitHub 的 macOS runner 常常排不到（等滿 15 分鐘被取消），`gh run rerun <id> --failed` 重跑。
  - 只在 unix 才跑的測試，輔助函式也要 `#[cfg(unix)]`。
  - worktree 沒有 `site/node_modules`：`ln -s ../../../../site/node_modules site/node_modules`，commit 前刪掉。根目錄 node_modules 讓 pnpm 自己裝。
  - 量網站速度的 1,000 張假網站在 `/private/tmp/claude-501/s/658866017140/scratchpad/sitebench`（暫存，可能被清掉；方法見量測紀錄）。
  - `cargo fmt --check` 本來就不過。repo 是 public。

## 2026-12-10 UUID＋960 時的紀錄（已合：#17、#18）
- 目標：照片 id 改隨機 UUID、照片多產一個 960 px（user 2026-12-10 決定）。計畫 `contact-sheet/docs/plans/2026-12-10-uuid-and-960.md`，兩個單位各一個 PR。結果見上面「現況」。

## 2026-12-10 等 user 決定時的紀錄（id 和 960 已決定，見上面）
- 目標：app 第一版做完了。剩下的都要 user 先做或先決定；user 回來後照 user 說的做。
- 現況：main 在 `979f6bd`（#16 合併），沒有開著的 worktree、PR 或分支。main 工作目錄只有這份 HANDOFF.md 沒提交。
  - #16：`site/` 的 `.mjs` 改成 `.ts`（`astro.config.ts`、`src/lib/rehype-photos.ts`、`src/lib/cameras.ts`），CSS 說明搬到 `site/README.md`「調整外觀」。改前改後 `site/dist` `diff -r` 完全一樣；`rehype-photos` 新舊版用同一棵 hast 樹比對輸出一樣（網站還沒有文章，build 走不到它）。CI 全過。
  - Home lint 同時改了（niwa #26，已同步 kumiko #47、tauri-template #26，`node lint/sync.ts --check` 過）：`no-comments` 也查 `.js`／`.mjs`／`.cjs`，CSS 註解掃整個 repo，`design/` 除外。`.astro` 檔裡的註解還沒有 lint（寫在 Home `docs/coding-standards.md`「待強制」）。
- 下一步：等 user。三件事（user 自己做／決定）：
  1. 第一次真的發布：用 app 匯入一張照片 → 發布 → 驗 CI、auto-merge、`https://zuexx.pages.dev/version.txt` 有那個 commit、狀態列走到「已上線」。出問題就用 `/diagnosing-bugs` 修。
  2. 兩張不同照片算出同一個 id 時，現在是擋下、要改檔名。要改 id 規則就另開 PR 改 `src-tauri/src/photo/process.rs` 的 `photo_id`（網站還沒有照片，現在改最便宜）。
  3. 手機首頁 LCP 約 4 秒：加 960 px 尺寸，或手機格子改用 640 px（畫質取捨）。量法見 `docs/measurements/2026-12-10-site-and-image-quality.md`。
- 已定案（user 2026-12-09，不要再問）：規格全部；畫面照 `design/app-main.html`；相機表在 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- 注意：
  - **不要自己推 `content` 分支**，也不要對真的 GitHub repo 跑發布。
  - GitHub 的 macOS runner 常常排不到（等滿 15 分鐘被取消、沒有步驟跑過），`gh run rerun <id> --failed` 重跑；這次 tauri-template #26 連續被取消 3 次，第 4 次才跑。
  - e2e `many`（1,000 張開啟到第一列 ≤ 1 秒）在 CI macOS 偶爾超時：平常約 520 ms，看過 918、1214 ms。同一份程式碼重跑就過。user 2026-12-10 決定不改測試，遇到就 `gh run rerun <id> --failed`，不要再提議改。
  - worktree 沒有 `site/node_modules`：`ln -s ../../../../site/node_modules site/node_modules`，用完刪掉。根目錄 node_modules 用 symlink 時 pre-commit 的 pnpm 會想重裝而失敗，commit 前刪掉 symlink 讓它自己裝。
  - `cargo fmt --check` 本來就不過。repo 是 public。

## 2026-12-10 清 site/ 註解時的紀錄（已合：contact-sheet #16；連帶 niwa #26、kumiko #47、tauri-template #26）
- 目標：app 第一版 10 個單位都合進 main 了。這次做 PLAN.md「待辦」裡不用等 user 的那條：清掉 `site/` 裡 lint 沒查到的註解（`site/src/styles/global.css`、`site/src/lib/rehype-photos.mjs`、`site/astro.config.mjs`），改成名稱，或把說明移到 `site/README.md`。同一個 PR 順手修 PLAN.md「目前進度」：單位 8、9 那兩行還寫著「待審查」，改成已合（PR #14、#15），最後加一行「2026-12-10 app 第一版完成，等 user 第一次真的發布」。
- 現況：main 在 `e158bc9`（#15 合併），沒有開著的 worktree、PR 或分支。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交。單位 9 合併前的本機全測：vitest 168、cargo lib 138（另外 1 個要 `--release` 才跑）、bridge 15、bridge bin 7、bindings 1、panic_log 1；build、lint、clippy、deny、`cd site && npm run check` 全過；`pnpm e2e:browser` 12 個流程全過。PR #15 的 CI（mac、windows、e2e-app、site、deny）全過。
- 下一步：開 worktree `contact-sheet/.claude/worktrees/site-comments`（分支 `chore/site-comments`），把這份 HANDOFF 帶過去一起提交，main 工作目錄再 `git checkout HANDOFF.md` → 改註解（網站輸出不能變：改之前和改之後各跑一次 `cd site && npm run build`，用 `diff -r` 比 `site/dist`，不同處只能是 `version.txt` 或時間戳）→ 想想能不能把「site 的 CSS／mjs 不寫註解」加進 lint（Home `lint/rules/`，照 Home AGENTS.md「修 agent 的錯」的順序；做得到就加）→ `pnpm lint`、`cd site && npm run check` 全過 → PR（`gh pr create` 附比對結果）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 清 worktree。
- 已定案（user 2026-12-09，不要再問）：規格全部；畫面照 `design/app-main.html`；相機表在 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- agent 決定、user 沒逐項確認：本機 main 有不只動內容的 commit（`blocked`）時擋下發布；`content` 上別台電腦的發布已合併時用 `--force-with-lease` 覆蓋；審查發現 4（重開時看不到「部署中」）不修（理由在計畫單位 9）。
- 等 user（不是這次範圍，收尾時列給 user，不要開頭就問）：
  - 第一次真的發布由 user 做：用 app 匯入一張照片 → 發布 → 驗 CI、auto-merge、`https://zuexx.pages.dev/version.txt` 有那個 commit、狀態列走到「已上線」。
  - 兩張不同照片算出同一個 id 時，現在是擋下、要改檔名；要改 id 規則就另開 PR 改 `src-tauri/src/photo/process.rs` 的 `photo_id`（網站還沒有照片，現在改最便宜）。
  - 手機首頁 LCP 約 4 秒：加 960 px 尺寸，或手機格子改用 640 px（畫質取捨）。
- 注意：
  - **不要自己推 `content` 分支**，也不要對真的 GitHub repo 跑發布。
  - GitHub 的 macOS runner 常常排不到（等滿 15 分鐘被取消），`gh run rerun <id> --failed` 重跑就好。這次 #14 也遇到一次。
  - 只在 unix 才跑的測試，它們用的輔助函式也要加 `#[cfg(unix)]`，不然 Windows clippy 會報 dead code（#14 踩過）。本機裝不了 Windows target，只能看 CI。
  - worktree 沒有 `site/node_modules`：`ln -s ../../../../site/node_modules site/node_modules`，用完刪掉。
  - `cargo fmt --check` 本來就不過。repo 是 public。

## 2026-12-10 單位 8、9 修審查時的紀錄（4 條：修 3、不修 1；PR #14、#15 已合）
- 目標：修 app 第一版單位 8 `publish-git`、單位 9 `ui-publish` 的審查發現，然後兩個都合進 main。
- 現況：
  - 審查報告：`contact-sheet/.decisions/audit-publish.md`（gitignored）。實驗程式 `contact-sheet/.decisions/audit-publish-tests.rs`（E1–E8，用法寫在報告「重現方式」）；狀態機和 hook 的實驗寫在各條發現裡。審查 session 沒有改程式，兩個 worktree 都沒有沒提交的改動。
  - 四條發現：
    1. （重要，8＋9）本機 main 有不在 `origin/main` 的程式 commit 時，`push`（`main:content`）會把它一起推出去、被自動合併；畫面把它說成「上次 push 失敗」並給「只重試 push」。push 完又多一個本機 commit 時，`remote()` 回 `NotPushed`，狀態永遠停在 `waitingCi`。
    2. （低，8）`commit` 失敗（merge 衝突中、pre-commit hook 失敗）時剛 add 的內容檔留在 index；hook 沒輸出時錯誤是空字串。
    3. （低，8）`content` 上有別的 clone 推的、還沒合併的 commit 時 push 永遠被拒，錯誤是 git 原文叫你 `git pull`。
    4. （低，9）app 重開時已合併、還沒上線 → `idle`，看不到「已合併，部署中」。
  - 分支和 worktree：單位 8 `contact-sheet/.claude/worktrees/publish-git`（`feat/publish-git`，已 push、沒開 PR）；單位 9 `contact-sheet/.claude/worktrees/ui-publish`（`feat/ui-publish` 在 `d7e235e`，疊在 8 上，已 push、沒開 PR）。兩個都還沒 merge 最新 main（#12、#13 之後），PLAN.md「目前進度」會衝突，兩邊的行都留。
  - 上次全測（`feat/ui-publish`）：vitest 164、cargo lib 131（另 1 個 `--release`）、bridge 15、bridge bin 7、bindings 1、panic_log 1，build、lint、clippy、deny、`cd site && npm run check`、`pnpm e2e:browser` 11 個流程全過。
- 下一步：照 pstack「新的實作 session 收到報告後」逐條判斷 → 在 `feat/publish-git` 修 1（後端部分）、2、3，在 `feat/ui-publish` 修 1（狀態機／視窗）、4（`feat/ui-publish` 先 merge `feat/publish-git`）；先寫會紅的測試 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny` 全過、`pnpm e2e:browser` → 更新 PLAN.md 進度（附審查結果）和計畫單位 8、9「不一樣的地方」→ 兩個分支 merge main → 單位 8 開 PR（`gh pr create` 附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 單位 9 merge main 後開 PR → 同樣合併 → 清 worktree。不成立或不修的發現寫明理由（例如 3、4 判斷不值得就寫進計畫的「不一樣的地方」）。
- 已定案（user 2026-12-09，不要再問）：規格全部；畫面照 `design/app-main.html`；相機表在 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- agent 決定、user 沒逐項確認：「已上線」看網站 `/version.txt`（Cloudflare 沒回報到 GitHub）；HTTP 用系統 `curl`；計畫單位 8、9 底下「實作完和上面寫的不一樣的地方」。
- 還沒問 user（不是這次範圍）：兩張不同照片算出同一個 id 時現在是擋下要改檔名；要改 id 規則就另開 PR 改 `src-tauri/src/photo/process.rs` 的 `photo_id`。
- 注意：
  - **不要自己推 `content` 分支**，也不要對真的 GitHub repo 跑發布：e2e 用本機 bare repo。第一次真的發布由 user 做，到時驗 CI、auto-merge、`https://zuexx.pages.dev/version.txt` 有 commit。
  - GitHub 的 macOS runner 常常排不到（等滿 15 分鐘被取消、沒有步驟跑過），`gh run rerun <id> --failed` 重跑就好。
  - worktree 沒有 `site/node_modules`：`ln -s ../../../../site/node_modules site/node_modules`，用完刪掉。
  - `cargo fmt --check` 本來就不過，不算問題。repo 是 public。
  - main 工作目錄的 `contact-sheet/HANDOFF.md` 是這份交接的未提交副本；把它帶進分支一起提交，`git pull` main 前先 `git checkout HANDOFF.md`。

## 2026-12-10 單位 8、9 交給審查時的紀錄（已審查，4 條發現，見 `.decisions/audit-publish.md`）
- 目標：獨立審查 app 第一版單位 8 `publish-git` 和單位 9 `ui-publish`（發布：只提交三個內容資料夾、push 到 `content` 分支、同步 main、發布視窗 F、狀態機、等 CI → 已合併 → 已上線）。兩個單位一起審（9 疊在 8 上，8 的一個錯是在 9 修的）。你沒看過實作過程，照 Home `.claude/skills/pstack/SKILL.md`「拷問改動」做：試著弄壞、每個發現用實際執行證明，只報不改。
- 現況：
  - main：單位 1–7、10 都合了（PR #3–#11）。
  - 野心升級（user 2026-12-09 要求「完成後用四個問題升級，不用問」）另外開了兩個只動 `site/` 的 PR，跟單位 8、9 無關：#12 `feat/publish-guard`（網站建置先檢查照片沒有 metadata，Cloudflare 不部署帶 GPS 的照片）、#13 `feat/site-speed`（單張照片頁版面跳動，直幅手機 CLS 0.519 → 0；實測紀錄 `contact-sheet/docs/measurements/2026-12-10-site-and-image-quality.md`）。兩個都已合進 main。#12 改了 `site/package.json`（`build` 先跑 `scripts/verify-photos.ts`、加 `test`、`@types/node`）。
  - 單位 8：worktree `contact-sheet/.claude/worktrees/publish-git`，分支 `feat/publish-git`（已 push，沒開 PR），實作 commit `3e4d4a3`。
  - 單位 9：worktree `contact-sheet/.claude/worktrees/ui-publish`，分支 `feat/ui-publish`（已 push，沒開 PR），疊在 `feat/publish-git` 上，實作 commit `ed37ecb`。
  - 兩個 worktree 都沒有沒提交的改動。兩個分支都還沒 merge 最新的 main（#12、#13 之後），開 PR 前要 merge，PLAN.md「目前進度」會衝突，兩邊的行都留。`feat/ui-publish` 上最後一次本機全測：vitest 164、cargo lib 131（另有 1 個 `--release` 才跑）、bridge 15、bridge bin 7、bindings 1、panic_log 1，build、lint、clippy、deny、`cd site && npm run check` 全過；`pnpm e2e:browser` 11 個流程全過（1,000 張開啟 568 ms）。
- 範圍：`git diff origin/main...feat/ui-publish`（單位 7 還沒合時用 `feat/ui-remove...feat/ui-publish`，約 32 個檔、+1,575 行）。
  - 單位 8：`src-tauri/src/publish.rs`（`PublishState`、`Remote`、`state`／`commit`／`push`／`sync_main`、`git()` 設 `GIT_TERMINAL_PROMPT=0`）、`publish_git_tests.rs`、`commands.rs` 的 `publish_state`／`publish_commit`／`publish_push`／`sync_main`、`src/commitMessage.ts`(+test)。
  - 單位 9：`src-tauri/src/progress.rs`(+`progress_tests.rs`：GitHub check-runs 走系統 `curl`、`ApiCache` 90 秒、網站 `/version.txt`）、`publish_progress` 指令、`src/publishFlow.ts`(+test，純 reducer)、`src/hooks/usePublish.ts`、`src/components/PublishDialog.tsx`／`PublishStatus.tsx`、`src/ipc/native.ts`、`site/astro.config.mjs`（`commit-stamp` integration 寫 `version.txt`）、`site/src/data/site.json`、e2e `publish`／`push-retry`／`publish-status`。
  - 計畫 `contact-sheet/docs/plans/2026-12-09-app-v1.md`「### 8.」「### 9.」和兩者底下的「實作完和上面寫的不一樣的地方」；規格 `contact-sheet/docs/specs/2026-12-09-app-v1-design.md`「發布」。
- 重點：
  - 反目標「發布到不該發布的東西」：`commit` 只能提交 `site/public/photos`、`site/src/data/photos`、`site/src/content/posts`；工作目錄有別的改動（程式、`HANDOFF.md`、已經 staged 的別的檔）時，commit 裡會不會混進去、別的 staged 會不會被弄掉。`--only` 只對有 staged diff 的路徑（空資料夾那個錯）。
  - 不在 main、main 落後／超前 origin、detached HEAD、merge 衝突中、pre-commit hook 失敗、沒有 origin、origin 不是 GitHub 時各會怎樣。`sync_main` 只快轉：分歧時會不會弄掉本機的 commit。
  - push 失敗（沒網路、沒權限、`content` 被別人推過、非快轉）後「只重試 push」是否推的是同一個 commit；`unpushed` 判斷對不對。
  - 狀態機 `publishFlow.ts`：開關視窗、輪詢中又發布、push 失敗後又提交、app 重開後從 git 狀態恢復，有沒有卡住或倒退的狀態。
  - `progress.rs`：curl 拿到非 JSON／限流（403）／重新導向時；check-runs 有 skipped／neutral／多個同名；`version.txt` 是空的或不是 sha；`merge-base --is-ancestor` 在 shallow fetch 時；快取鍵和「Unknown 不快取」。網址只接受 https（`site_url`）。
  - 安全：repo 是 public；commit 訊息來自檔名或標題時能不能注入 git 參數（`-` 開頭）；curl 參數有沒有可能被網址注入。
- 下一步：審查，報告寫 `contact-sheet/.decisions/audit-publish.md`（目標、發現附重現方式、捨棄的懷疑），寫完用 `/next-session --repo contact-sheet --task fix --name "publish 修審查"` 交棒。修審查的 session：在 `feat/publish-git` 修單位 8 的發現、在 `feat/ui-publish` 修單位 9 的（`feat/ui-publish` 再 merge `feat/publish-git`）→ 全部測試 → 單位 8 開 PR（`gh pr create` 附測試數字）→ CI 全過 → `gh pr merge <n> --merge --repo Zuexx/contact-sheet`（單獨一行）→ 單位 9 merge main 後開 PR → 同樣合併 → 清 worktree。
- 已定案（user 2026-12-09，不要再問）：規格全部；畫面照 `design/app-main.html`（user 看過截圖：「先這樣，有問題之後再改」）；相機表在 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- agent 決定、user 沒逐項確認：
  - 「已上線」不看 Cloudflare 的檢查：實測 Cloudflare Pages 沒回報任何 check／status／deployment 到 GitHub，改成網站建置時寫 `/version.txt`（`CF_PAGES_COMMIT_SHA`），app 讀線上的檔案判斷。網址放 `site/src/data/site.json`。
  - HTTP 用系統 `curl`，不用 `ureq`（`webpki-roots` 的 CDLA-Permissive-2.0 不在 `deny.toml` 允許清單，不放寬授權政策）。
  - 計畫單位 8、9 底下「實作完和上面寫的不一樣的地方」那幾條。
- 還沒問 user：兩張不同照片算出同一個 id（檔名全是非 ASCII、同一秒，例如 `貓.jpg`／`狗.jpg`）時，現在是偵測後擋下、要改檔名才能匯入。網站還沒有照片，現在改 id 規則成本最低；要改就另開 PR 改 `src-tauri/src/photo/process.rs` 的 `photo_id`（`site/scripts/photos.mjs` 已經刪了）。不是這次審查的範圍。
- 注意：
  - **不要自己推 `content` 分支**，也不要對真的 GitHub repo 跑發布：e2e 用本機 bare repo。第一次真的發布由 user 做，到時驗 CI、auto-merge、`https://zuexx.pages.dev/version.txt` 有 commit。
  - GitHub 的 macOS runner 這兩天常常排不到：job 等滿 15 分鐘沒開始就被取消（沒有任何步驟跑過），`gh run rerun <id> --failed` 重跑就好，不是程式的問題。
  - worktree 沒有 `site/node_modules`，跑 `cd site && npm run check` 前 `ln -s ../../../../site/node_modules site/node_modules`，用完刪掉。
  - `pnpm e2e:browser` 說明見 README「e2e」；`publish-status` 只有瀏覽器模式（fake `publish_progress`）。
  - `cargo fmt --check` 本來就不過，不算發現。repo 是 public。
  - main 工作目錄的 `contact-sheet/HANDOFF.md` 是這份交接的未提交副本；修審查的 session 把它帶進分支一起提交，`git pull` main 前先 `git checkout HANDOFF.md`。

## 2026-12-09 單位 5 開始實作時的紀錄（單位 5–7、10 已合：PR #8、#9、#11、#10）
- 目標：實作 app 第一版單位 5 `ui-library`（主畫面：格狀 A、單張 C、第一次開啟選 repo），截圖給 user 看觀感，讓它合進 main。
- 現況：main 在 `cec4eb9`（單位 4 `photo-import` 的 PR #7 已合，CI mac／windows／e2e-app 全過）。單位 1–4 都合了，沒有開著的 worktree 和 PR。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（main 有分支保護，不能直接 push）。最後一次本機測試：vitest 91、cargo lib 108（另有 1 個 `--release` 才跑）、bridge 15、bridge bin 7、bindings 1、panic_log 1，clippy、deny 全過。
- 下一步：讀 `contact-sheet/PLAN.md`、規格 `contact-sheet/docs/specs/2026-12-09-app-v1-design.md`、小樣 `contact-sheet/design/app-main.html`、計畫 `contact-sheet/docs/plans/2026-12-09-app-v1.md`「資料形狀／前端」和「### 5. `ui-library`」。開 worktree `contact-sheet/.claude/worktrees/ui-library`（分支 `feat/ui-library`），把這份 HANDOFF 帶過去和實作一起提交，main 工作目錄再 `git checkout HANDOFF.md` → 照計畫先寫 vitest／e2e 再實作 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny` 全過、e2e 照 README「e2e」跑（Mac 只能 `pnpm e2e:browser`）→ 截圖給 user 看觀感（計畫標「觀感，截圖給 user」，這一步要等 user）→ 更新 PLAN.md 進度 → commit → push、`gh pr create`（附測試數字）→ CI 全過 → `gh pr merge --merge`（單獨一行、帶 `--repo Zuexx/contact-sheet`）→ 清 worktree → 單位 6 `ui-import`。
- 已定案（user 2026-12-09，不要再問）：規格全部；畫面格狀（A）和單張大圖（C）隨時切換、照 `design/app-main.html`；相機表在 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- 注意：
  - 後端指令和事件的型別在 `contact-sheet/src/ipc/bindings.ts`（specta 產生，`pnpm test:rust` 的 bindings 測試會重產）。相簿是 `album`（`Library` 直接用 `PhotoRecord`＋`unreadable`＋`total_bytes`），縮圖用 `image_bytes(id, size)` 回原始 bytes，改標題 `update_text`。
  - 還沒問 user、單位 4 修審查時 agent 自己決定的：兩張不同照片算出同一個 id（檔名全是非 ASCII、同一秒，例如 `貓.jpg`／`狗.jpg`）時，不改 id 規則，改成偵測後擋下、要改檔名才能匯入（詳見計畫單位 4「審查」）。原本以為改 id 規則會動到網站既有網址，但網站現在還沒有照片，所以現在改的成本最低。user 如果想改成不用改檔名，就另開 PR，`src-tauri/src/photo/process.rs` 的 `photo_id` 和 `site/scripts/photos.mjs` 一起改。單位 5 不受影響。
  - 介面文字一律 `tr("中文")`，英文放 `src/locales/en.ts`（`i18n.coverage.test.ts` 會檢查）。
  - worktree 沒有 `site/node_modules`，要跑 `cd site && npm run check` 時 `ln -s ../../../../site/node_modules site/node_modules`，用完刪掉。
  - 不要自己推 `content` 分支（對外動作，留到單位 9）。`cargo fmt --check` 本來就不過。
  - repo 是 public。

## 2026-12-09 單位 4 修審查時的紀錄（3 條全修，見 PLAN.md 和計畫單位 4「審查」）
- 目標：修 app 第一版單位 4 `photo-import` 的審查發現，然後讓它合進 main。
- 現況：worktree `contact-sheet/.claude/worktrees/photo-import`，分支 `feat/photo-import`（還沒 push、沒開 PR），比 main `f6bcf3c` 多實作 `11187dd` 和交接 `2e50c6a` 兩個 commit。worktree 沒有沒提交的改動。審查 session 沒有改程式。上次全部測試：vitest 91、cargo lib 103（另有 1 個 `--release` 才跑）、bridge 15、bridge bin 7、bindings 1、panic_log 1，clippy、deny 全過。
- 審查報告：`contact-sheet/.decisions/audit-photo-import.md`（gitignored）。實驗程式在 `contact-sheet/.decisions/audit-photo-import-tests.rs`，用法寫在報告的「重現方式」。三條發現：
  1. 檔名全是非 ASCII、拍攝時間同一秒的兩張不同照片，id 都是 `20240501-093000-`：scan 會說「已匯入／同批重複」，Replace 會把別張照片蓋掉（實測）。id 規則和 `site/scripts/photos.mjs` 一樣，修法要自己判斷（Duplicate 判斷也比對記錄的 `file`、slug 空的時候改用內容雜湊……）；動到 id 規則時，app 和網站要在同一個 PR 一起改。
  2. 取消擋不住正在等像素額度的照片（實測：第一張完成時取消，後面 3 張大圖照樣寫入），而且 `import_one` 在拿額度前就把整個原檔讀進記憶體。方向：拿到 permit 後再檢查一次 cancel；`pixels()` 改成只讀檔頭，讀檔移到拿到 permit 之後。
  3. 直接選到 FIFO 時 scan 永遠卡住（實測 3 秒逾時）。直接選的路徑也要求 `is_file()`。
- 下一步：逐條判斷 → 修掉成立的並補測試（先寫會紅的測試）→ `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny` 全過 → 更新 PLAN.md 進度（單位 4 加一行，附審查結果）→ commit → push、`gh pr create`（附測試數字）→ CI 全過 → `gh pr merge --merge`（單獨一行、帶 `--repo Zuexx/contact-sheet`）→ 清 worktree → 下一個單位 5 `ui-library`（計畫 `contact-sheet/docs/plans/2026-12-09-app-v1.md`）。
- 已定案（user 2026-12-09，不要再問）：規格全部；相機表在 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- 注意：
  - main 工作目錄的 `contact-sheet/HANDOFF.md` 沒有提交，裡面有別的 session 加的「Cloudflare Pages 已連（PR #6）」。main 現在可能已經比 `f6bcf3c` 新（PR #6），開 PR 前先把 `feat/photo-import` rebase 到最新的 main；`git pull` main 前先把這份 HANDOFF 帶進分支或 `git checkout HANDOFF.md`。
  - 寫入一律走 `store::commit_photo`，它自己會拿鎖，呼叫前不要自己拿（std Mutex 不能重入）。
  - 發現 2 的實驗要用 release 跑（第一次編譯約 7 分鐘）；debug 測試約 8–20 秒。
  - 不要自己推 `content` 分支（對外動作，留到單位 9）。`cargo fmt --check` 本來就不過。
  - repo 是 public。

## 2026-12-09 單位 4 交給審查時的紀錄（已審查，3 條發現，見 `.decisions/audit-photo-import.md`）
- 目標：獨立審查 app 第一版單位 4 `photo-import`（匯入批次：scan 列出新照片／已匯入／同批重複／不支援、run 並行處理＋取消＋逐張事件、不認得的機型、大圖同時處理的像素上限）。你沒看過實作過程，照 Home `.claude/skills/pstack/SKILL.md`「拷問改動」做：試著弄壞、每個發現用實際執行證明，只報不改。
- 重點：
  - 反目標「原圖被修改、搬走或刪除」：`import.rs` 只經 `Original`（`read`／`open`／`modified`）碰原圖嗎？前端傳的 `source` 是任意路徑（指到 repo 裡的檔案、符號連結、`site/public/photos/<id>/640.webp` 自己）會怎樣。
  - scan 算的 id 和 run 時 `process()` 算的是否永遠一樣（`process::identify` vs `process`：EXIF 在容器和解碼器兩處、時間格式錯、沒有 EXIF 用修改時間、檔名大小寫／中文）。不一樣時 Replace／New 會不會寫錯照片。
  - 取消：`cancel` 在 rayon `par_iter` 中途設，已開始的做完、沒開始的沒有輸出；取消和寫入（`store::commit_photo` 的全域鎖）之間會不會留半張。
  - `Budget`（`MAX_PIXELS_IN_FLIGHT` 1.2 億）：會不會死鎖（比上限大的照片、`pixels()` 失敗、panic 時 permit 有沒有還）；在 rayon 執行緒上用 Condvar 等會不會卡住整個 pool。
  - `Importing`：同時兩個 `run_import` 第二個回錯誤；`spawn_blocking` 被 drop／panic 時鎖有沒有放掉；`cancel_import` 沒在跑時回 false。
  - scan：資料夾只看第一層、略過隱藏檔、同一檔被選兩次只列一次（`canonicalize`）、讀不到的資料夾；上千張時的速度（只讀檔頭和 EXIF，JPEG 沒 EXIF 時解碼器會讀整個檔）。
  - 不認得的機型：和網站 `site/src/lib/cameras.mjs` 的 `cameraInfo`（只看 trim 過的 model）判斷一致嗎。
- 現況：worktree `contact-sheet/.claude/worktrees/photo-import`，分支 `feat/photo-import`（還沒 push、沒開 PR），從 main `f6bcf3c` 長出來，實作 commit `11187dd` 加這份交接 commit。沒有沒提交的改動。本機 `pnpm build`、`pnpm test`（vitest 91）、`pnpm test:rust`（lib 103＋1 個 `--release` 才跑、bridge 15、bridge bin 7、bindings 1、panic_log 1；import 14 個是新的）、`pnpm lint`、`pnpm lint:rust`（clippy 無警告）、`pnpm deny` 全過；commit 時 pre-commit 的 `pnpm check` 也過。改壞檢查做過：拿掉隱藏檔略過、取消檢查、額度等待、解碼器 EXIF、同批去重，各自有測試變紅。
- 範圍：`git diff main...feat/photo-import`。新檔 `src-tauri/src/photo/import.rs`、`import_tests.rs`；改 `process.rs`（`identify`、`pixels`、`ProcessError::Unsupported`、`exif_from_raw`）、`process_tests.rs`、`original.rs`（`open()`）、`store.rs`（`imported_at`、`Write` 加 Deserialize／specta::Type）、`commands.rs`（3 個指令）、`events.rs`、`ipc.rs`、`lib.rs`（manage `Importing`）、`tests/bridge.rs`、`src/ipc/bindings.ts`、`Cargo.toml`（rayon）。計畫 `contact-sheet/docs/plans/2026-12-09-app-v1.md`「資料形狀／後端」的 import 部分和「### 4. `photo-import`」底下的「實作完和上面寫的不一樣的地方」；規格 `contact-sheet/docs/specs/2026-12-09-app-v1-design.md`「照片處理」「匯入流程」。
- 下一步：審查，報告寫 `contact-sheet/.decisions/audit-photo-import.md`（目標、發現附重現方式、捨棄的懷疑），寫完用 `/next-session --repo contact-sheet --task fix --name "photo-import 修審查"` 交棒。修審查的 session：修完 → 全部測試 → push、`gh pr create`（附測試數字）→ CI 全過 → `gh pr merge --merge`（單獨一行、帶 `--repo Zuexx/contact-sheet`）→ 清 worktree → 下一個單位 5 `ui-library`。
- 已定案（user 2026-12-09，不要再問）：規格全部；相機表在 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- agent 決定、user 沒逐項確認：計畫單位 4 底下「實作完和上面寫的不一樣的地方」那幾條（`Done` 帶 source、`Camera` struct、像素額度 1.2 億、隱藏檔略過、`imported` 用本機日期、`cameras.json` 讀不到就不列）。
- 注意：
  - main 工作目錄的 `contact-sheet/HANDOFF.md` 是這份交接的未提交副本（分支上有同樣內容的 commit）；之後 `git pull` main 前先 `git checkout HANDOFF.md`。
  - 不要自己推 `content` 分支（對外動作，留到單位 9）。
  - `cargo fmt --check` 本來就不過（repo 沒套 rustfmt），不算發現。
  - debug 測試約 8–20 秒；`pnpm deny` 印的 unmatched license allowance 是警告，本來就有。
  - repo 是 public。

## 2026-12-09 單位 4 開始實作時的紀錄（已實作，見上面）
- 目標：實作 app 第一版單位 4 `photo-import`（匯入批次），讓它合進 main。
- 現況：main 在 `f6bcf3c`，單位 1（PR #3）、2（PR #4）、3（PR #5）都合了，沒有開著的 worktree 和 PR。main 工作目錄只有這份 `contact-sheet/HANDOFF.md` 沒提交（main 有分支保護，不能直接 push）；開 worktree 後把這份帶過去，和實作一起提交，main 工作目錄再 `git checkout HANDOFF.md`。合併前的最後一次本機測試（單位 3 rebase 到 main 之後）：vitest 91、cargo lib 89（另有 1 個要 `--release` 才跑）、bridge 14、bridge bin 7、bindings 1、panic_log 1，clippy、deny、`cd site && npm run check` 全過；PR #5 的 CI（mac、windows、e2e-app）全過。
- 下一步：讀 `contact-sheet/PLAN.md`、規格 `contact-sheet/docs/specs/2026-12-09-app-v1-design.md`「匯入」、計畫 `contact-sheet/docs/plans/2026-12-09-app-v1.md`「資料形狀／後端」和「### 4. `photo-import`」。開 worktree `contact-sheet/.claude/worktrees/photo-import`（分支 `feat/photo-import`）→ 照計畫寫測試再實作 `src-tauri/src/photo/import.rs`、指令 `scan_import`／`run_import`／`cancel_import`、事件 `ImportEvent` → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny` 全過 → 更新 PLAN.md 進度 → commit → 用 `/next-session --repo contact-sheet --task review --name "photo-import 審查"` 交給獨立審查（計畫標明單位 4 要審查）。
- 已定案（user 2026-12-09，不要再問）：規格全部；相機表在 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- agent 決定、user 沒逐項確認：單位 3 的「實作完和上面寫的不一樣的地方」（計畫裡）；單位 3 修審查時，store 的寫入用一把全域鎖（`store.rs` 的 `one_writer()`，在 `commit_photo`／`update_text`／`remove_photo`／`clean_leftovers` 裡面拿），同一時間只跑一個。
- 注意：
  - 寫入一律走 `store::commit_photo(paths, processed, Write::New | Write::Replace)`，它自己會拿鎖；不要在呼叫前自己拿鎖（std Mutex 不能重入，會卡死）。rayon 平行處理 `process()` 沒問題，寫入會自動排隊。
  - 單位 4 用 rayon 時要限制同時處理的大圖數：一張 1 億像素 16-bit TIFF 解碼峰值約 1–2 GB（PLAN 待辦）。
  - `process()` 在單位 2 修審查後的行為：透明圖保留 alpha、壞掉的 ICC 會被忽略、像素上限 2.68 億；時間改用 jiff（chrono 有 RUSTSEC 公告）。`Original::new(path)` 是讀原圖的唯一入口。
  - 不要自己推 `content` 分支（對外動作，留到單位 9）。
  - `cargo fmt --check` 本來就不過（repo 沒套 rustfmt）。
  - worktree 沒有 `site/node_modules`，要跑 `npm run check` 時 `ln -s ../../../../site/node_modules site/node_modules`，用完刪掉。
  - repo 是 public。

## 2026-12-09 單位 3 交給審查時的紀錄（已審查、7 條全修，PR #5 已合）
- 目標：獨立審查 app 第一版單位 3 `photo-store`（寫入、相簿、設定：照片寫進 repo 的原子性、當掉後收拾、改標題、移除擋下、待發布清單、選 repo、縮圖回原始 bytes）。你沒看過實作過程，照 Home `.claude/skills/pstack/SKILL.md`「拷問改動」做：試著弄壞、每個發現用實際執行證明，只報不改。
- 重點：
  - 反目標「匯入到一半當掉，留下只做一半的照片」：`commit_photo_with` 每一步之間當掉（不只測試注入的點，也想想 rename 本身失敗、Windows 上 rename 資料夾、磁碟滿）後，`clean_leftovers` 能不能永遠回到「全舊」或「全新」；`recover` 的判斷（`.tmp-<id>.json` 在＝還沒提交）有沒有猜錯的情況。
  - 路徑安全：前端傳的 `id`、`size` 能不能逃出 `site/public/photos/`、`site/src/data/photos/`（`PhotoId::parse`）。`clean_leftovers` 會刪 `.tmp-*`，會不會刪到不該刪的。
  - `remove_photo` 擋下：id 字串比對的邊界、子資料夾、非 `.md` 檔、符號連結。
  - `pending()`：`git status` 解析（-z、中文檔名、staged＋unstaged、rename、submodule、不是 git repo、git 不在 PATH）。
  - `validate_repo`：符號連結、子資料夾、worktree（`.git` 是檔案）、Windows 路徑。
  - `update_text`：其他欄位的位元組是否完全不變（`float_roundtrip`）、同時改同一張。
  - 相機表搬到 `site/src/data/cameras.json`：網站行為不變（`cd site && npm run check`；worktree 沒有 `site/node_modules`，可以 `ln -s ../../../../site/node_modules site/node_modules`，用完刪掉）。
- 現況：worktree `contact-sheet/.claude/worktrees/photo-store`，分支 `feat/photo-store`（還沒 push、沒開 PR），從 `feat/photo-process` 的 `af488cc` 長出來（**不含**單位 2 修審查的 `8b233eb`），比它多三個 commit：HANDOFF、實作 `0989354`、這份交接（`git log` 最上面）。沒有沒提交的改動。本機 `pnpm build`、`pnpm test`（vitest 91 過）、`pnpm test:rust`（lib 75、bridge 14、bindings 1、panic_log 1、bridge bin 7 全過；store 32、publish 7、settings 8 是新的）、`pnpm lint`、`pnpm lint:rust`（clippy 無警告）、`pnpm deny`、`cd site && npm run check` 全過；commit 時 pre-commit 的 `pnpm check` 也過。store 測試做過改壞檢查（拿掉倒回、收拾時刪舊圖、拿掉 id 邊界、跳過 metadata 檢查，各自有測試變紅）。
- 範圍：`git diff af488cc..feat/photo-store`。新檔 `src-tauri/src/photo/store.rs`、`store_tests.rs`、`src-tauri/src/publish.rs`、`publish_tests.rs`、`src-tauri/src/settings.rs`、`settings_tests.rs`、`site/src/data/cameras.json`；改 `commands.rs`（`ActiveRepo` 和 6 個指令）、`ipc.rs`（`RawBytes`）、`lib.rs`（啟動時讀設定、`clean_leftovers`）、`tests/bridge.rs`、`src/ipc/bindings.ts`、`site/src/lib/cameras.mjs`、`Cargo.toml`（dev 加 tempfile；serde_json 開 float_roundtrip）。規格 `contact-sheet/docs/specs/2026-12-09-app-v1-design.md`，計畫 `contact-sheet/docs/plans/2026-12-09-app-v1.md`「資料形狀／後端」「單位 3」（單位 3 底下有「實作完和上面寫的不一樣的地方」）。
- 下一步：審查，報告寫 `contact-sheet/.decisions/audit-photo-store.md`（目標、發現附重現方式、捨棄的懷疑），寫完用 `/next-session --repo contact-sheet --task fix --name "photo-store 修審查"` 交棒（寫交接前先看 `contact-sheet/HANDOFF.md` 下面那段 photo-process 是不是還有人要用，要的話照樣保留）。修審查的 session：修完 → 等單位 2 合進 main → `feat/photo-store` rebase 到 main（會和單位 2 修審查的 `process.rs` 改動接上，`process()` 簽名有變要跟著改）→ 全部測試 → push、`gh pr create`（附測試數字）→ CI 全過 → `gh pr merge --merge`（單獨一行、帶 `--repo Zuexx/contact-sheet`）→ 清 worktree → 下一個單位 4 `photo-import`。
- 已定案（user 2026-12-09，不要再問）：規格全部；相機表搬 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋；單位 3 和單位 2 的審查／修正平行做。
- agent 決定、user 沒逐項確認：計畫「實作完和上面寫的不一樣的地方」那幾條（JSON 先暫存當「還沒提交」記號、repo 放 app state 不讓前端傳路徑、`Library` 直接用 `PhotoRecord`＋`unreadable`、id 比對用 ASCII 邊界、指令都是 async）。
- 注意：
  - 不要改 `src-tauri/src/photo/process.rs`、`process_tests.rs`、`test_images.rs`（單位 2 修審查已改，在另一個分支）。
  - 不要自己推 `content` 分支（對外動作，留到單位 9）。
  - `cargo fmt --check` 本來就不過（repo 沒套 rustfmt），不算發現。
  - repo 是 public。

## 2026-12-09 單位 3 開始實作時的紀錄
- 目標：實作 app 第一版單位 3 `photo-store`（寫入、相簿、設定），照 `contact-sheet/docs/plans/2026-12-09-app-v1.md`「單位 3」和規格 `contact-sheet/docs/specs/2026-12-09-app-v1-design.md`。user 2026-12-09 要求和單位 2 的審查**平行**做（額度 12/11 重置前用完）。
- 現況：worktree `contact-sheet/.claude/worktrees/photo-store` 已開好，分支 `feat/photo-store`，從 `feat/photo-process`（單位 2，還沒合進 main）長出來，沒有新 commit。另一個 session 同時在 `contact-sheet/.claude/worktrees/photo-process` 審查單位 2，之後會有修審查的 session 改 `src-tauri/src/photo/process.rs`、`process_tests.rs`。
- 下一步：
  1. 先把這段交接複製進 `feat/photo-store` 分支的 `HANDOFF.md`（main 工作目錄這份之後會被審查 session 覆蓋成「修審查」的交接）。
  2. 照計畫單位 3：第一步驗 `tauri::ipc::Response` 進 specta binding，結果寫回計畫；TDD；`pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust` 全過。
  3. 單位 3 標「審查」：做完用 `/next-session --repo contact-sheet --task review --name "photo-store 審查"` 交給獨立審查 session（寫交接前先看 main 工作目錄的 `HANDOFF.md` 最上面是不是別的 session 還要用的，是的話把兩段都保留、標清楚哪段給誰）。
- 已定案（user 2026-12-09，不要再問）：規格全部；相機表搬 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋；單位 3 和單位 2 審查平行做。
- 注意：
  - 不要改 `src-tauri/src/photo/process.rs`、`process_tests.rs`、`test_images.rs`（修審查的 session 會改，避免衝突）。要用 `process()` 就照現在的簽名 `process(bytes, file_name, fallback_time) -> Result<Processed, ProcessError>`。
  - 單位 2 合進 main 後，`feat/photo-store` rebase 到 main（或 merge main）再開 PR；PR 要等單位 2 先合。
  - 不要自己推 `content` 分支（對外動作，留到單位 9）。合 PR 的指令單獨一行、帶 `--repo Zuexx/contact-sheet`。
  - repo 是 public。

## 2026-12-09 單位 2 交給審查時的紀錄
- 目標：獨立審查 app 第一版單位 2 `photo-process`（Rust 照片處理核心：bytes 進 → `PhotoRecord`＋640／1280／2048 WebP 出，不碰檔案系統）。你沒看過實作過程，照 Home `.claude/skills/pstack/SKILL.md`「拷問改動」做：試著弄壞、每個發現用實際執行證明，只報不改。重點：輸出有沒有可能帶 metadata（GPS、序號、ICC）、色彩轉換、轉正、id 和 JSON 跟 `site/scripts/photos.mjs` 是否一致、怪檔案（16-bit TIFF、PNG 透明、CMYK JPEG、灰階 ICC、超大圖、壞掉的 EXIF）會不會 panic。
- 現況：worktree `contact-sheet/.claude/worktrees/photo-process`，分支 `feat/photo-process`（還沒 push、沒開 PR），比 main 多一個實作 commit 加一個 HANDOFF commit，沒有沒提交的改動。本機 `pnpm build`、`pnpm lint`、`pnpm test`（vitest 91 過）、`pnpm lint:rust`（clippy 無警告）、`pnpm test:rust`（lib 28 過，其中 photo 19 個）、`pnpm deny`（licenses、bans、sources ok）全過；commit 時 pre-commit 的 `pnpm check` 也過。
- 範圍：`git diff main...feat/photo-process`。新檔 `src-tauri/src/photo/{mod,record,original,process,process_tests,test_images}.rs`；`src-tauri/src/lib.rs` 加 `pub mod photo`（pub 是為了不讓還沒被指令用到的函式出 dead_code 警告）；`Cargo.toml` 加 image（jpeg/png/tiff/webp）、kamadak-exif、fast_image_resize、webp、lcms2、chrono（只開 clock）、base64，dev 加 img-parts。規格 `docs/specs/2026-12-09-app-v1-design.md`「照片處理」，計畫 `docs/plans/2026-12-09-app-v1.md`「資料形狀／後端」和「單位 2」。
- 下一步：審查，報告寫 `contact-sheet/.decisions/audit-photo-process.md`（目標、發現附重現方式、捨棄的懷疑），寫完用 `/next-session --repo contact-sheet --task fix --name "photo-process 修審查"` 交棒。修審查的 session 修完站得住的發現 → push 分支、`gh pr create`（附測試數字）→ CI 全過 → `gh pr merge --merge`（單獨一行、帶 `--repo Zuexx/contact-sheet`）→ 清 worktree → 接單位 3 `photo-store`。
- 已定案（user 2026-12-09，不要再問）：規格全部；相機表搬 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- agent 決定、user 沒逐項確認：計畫裡的做法比較（縮圖走指令回傳 bytes、git 用 CLI、待發布從 git status 算、發布進度從 git＋GitHub API 推）；單位 1 的 push main 一律全測。單位 2 實作時的小決定：
  - 一律轉成 RGB8 再處理（透明度丟掉、16-bit 降成 8-bit）：輸出只有 `VP8 ` chunk。`webp_has_metadata` 只放行 `VP8 `／`VP8L`／`ALPH`，以及 flags 只有 alpha 位元的 `VP8X`；解析不了、RIFF 長度不符、有其他 chunk 都算「有 metadata」。
  - ICC：解析得了而且是 RGB 描述檔才轉（Perceptual），sRGB 也照轉（實測誤差 ≤3）；CMYK、灰階描述檔直接忽略（`image` 已經轉成 RGB）；解析不了的 ICC 也忽略。
  - 時間：`DateTimeOriginal` → `DateTimeDigitized`（exifr 的 CreateDate；計畫原本寫 `DateTime` 是錯的，已改）→ 原圖修改時間（本機時區）；EXIF 時間格式不對（例如 `0000:00:00`）時往下一個找。
  - 焦距、光圈、快門 0 或負數當成沒有（exifr 的 `FocalLength ?` 也是）；`focal35` 0 當沒有（exifr 會留 0，網站顯示不受影響）。
  - 佔位圖：64 px（可放大，和 sharp 一樣）→ 24 px，WebP 品質 40；主色從 64 px 那張算。
  - Adobe RGB 測試：計畫原本寫「純紅 R 降低」不成立（紅、藍原色兩者相同，純紅超出 sRGB 被截在 255），改成 (200,100,100) 的 R 升高、無 ICC 的對照不變，計畫已改。
  - `Original::new(path)` 是唯一建構方式，只有 `read`、`file_name`、`modified`；單位 4 才會用到。
  - `ProcessError` 的訊息用 `trf!`（Decode／Color／Resize）。
- 注意：
  - `ImageReader` 用預設記憶體上限（512 MB），超大圖會回 Decode 錯誤，沒測。
  - debug 測試要約 7 秒（2100 px 的圖在 debug 縮放）。
  - `content` 分支真的跑一次是對外動作，留到單位 9 user 第一次發布時一起驗，不要自己推 `content`。
  - actionlint 沒跑過（安裝被 auto mode 擋）。
  - ~~等 user：Cloudflare Pages 連 repo~~ 2026-12-09 已連好（https://zuexx.pages.dev，PR #6）。
  - repo 是 public：草稿文章（`draft: true`）在 repo 看得到；commit 作者 email 公開。
  - main 工作目錄的 `contact-sheet/HANDOFF.md` 是這段交接的未提交副本（分支上有同樣內容的 commit）；之後 `git pull` main 前先 `git checkout HANDOFF.md`。
