# Contact Sheet 交接

## 下一個 session（2026-12-09，模型：opus）
- 目標：獨立審查 app 第一版單位 1 `ci-content`（只動照片和文章的 commit，CI 5 分鐘內全綠；push `content` 時 Actions 開 PR 並自動合併；pre-commit 略過純內容的 commit）。你沒看過實作過程，照 Home `.claude/skills/pstack/SKILL.md`「拷問改動」做：試著弄壞、每個發現用實際執行證明，只報不改。
- 現況：worktree `contact-sheet/.claude/worktrees/ci-content`，分支 `feat/ci-content`（還沒 push、沒開 PR），比 main 多一個實作 commit 加一個 PLAN／HANDOFF commit，沒有沒提交的改動。本機 `pnpm build`、`pnpm lint`、`pnpm test`（vitest 84 過）、`pnpm test:rust` 全過，commit 時 pre-commit 跑完整 `pnpm check` 也過。
- 範圍：`git diff main...feat/ci-content`。改的檔：`.github/content-paths`（新）、`scripts/changes.ts`＋`changes.test.ts`（新）、`.github/workflows/test.yml`（push 加 `content`、`changes` job、`test`／`e2e-app` 每個 step 加 `if: needs.changes.outputs.code == 'true'`）、`.github/workflows/content-pr.yml`（新）、`.githooks/pre-commit`、`scripts/githooks.test.ts`（加 4 個真 git repo 案例）、`.gitignore`（`.tmp-*` 暫存）。規格 `docs/specs/2026-12-09-app-v1-design.md`，計畫 `docs/plans/2026-12-09-app-v1.md`「CI 與 hook」和「單位 1」。
- 下一步：審查，報告寫 `contact-sheet/.decisions/audit-ci-content.md`（目標、發現附重現方式、捨棄的懷疑），寫完用 `/next-session --repo contact-sheet --task fix --name "ci-content 修審查"` 交棒。新實作 session 修完站得住的發現 → push 分支、`gh pr create`（附測試數字）→ CI 全過 → `gh pr merge --merge`（單獨一行、帶 `--repo Zuexx/contact-sheet`）→ 清 worktree → 接單位 2 `photo-process`。
- 已定案（user 2026-12-09，不要再問）：規格全部；相機表搬 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- agent 決定、user 沒逐項確認：計畫裡的做法比較（縮圖走指令回傳 bytes、git 用 CLI、待發布從 git status 算、發布進度從 git＋GitHub API 推）。單位 1 實作時的小決定：
  - `contentOnly(changed, paths)` 純內容回 true、空清單回 false；CLI 印 `code=!contentOnly`（計畫列的 true／false 是 `code` 的值）。
  - hook 和 CI 都用 `git -c core.quotePath=false diff --name-only --no-renames`：中文檔名不被加引號；不加 `--no-renames` 時把程式檔搬進內容資料夾只會列新路徑而混過（測試有改壞檢查）。
  - hook 在 `unset $(git rev-parse --local-env-vars)` **之前**判斷：`git commit --only` 用暫存 index（`GIT_INDEX_FILE`），unset 後就看不到（單位 8 發布用 `--only`）。git 指令失敗、沒有 content-paths、沒有 staged 檔都照舊跑 `pnpm check`。
- 注意：
  - workflow 沒在 GitHub 跑過。本機驗了：ruby 解析兩個 yml；把 `changes` step 的 shell 抽出來在暫存 clone 跑 7 種情況（content／main／PR × 純內容／有程式、`before` 全 0）結果都對。actionlint 安裝被 auto mode 擋下，沒跑。這個 PR 本身的 CI 會完整跑（改的是程式），可驗 step 層 if 時 job 名稱不變。
  - `changes` job 失敗時 `test` 整個 skip，矩陣只回報 `test`，必要檢查會卡住不能合（偏安全，沒處理）。
  - Actions 用 `GITHUB_TOKEN` 開的 PR 不會觸發 `pull_request` workflow；靠 push `content` 那次在同一個 sha 回報的檢查滿足必要檢查。這要到單位 9 真的發布才驗得到。
  - `content` 分支真的跑一次是對外動作，留到單位 9 user 第一次發布時一起驗，不要自己推 `content`。
  - main 工作目錄的 `contact-sheet/HANDOFF.md` 是這段交接的未提交副本（分支上有同樣內容的 commit）；之後 `git pull` main 前先 `git checkout HANDOFF.md`。
  - 等 user：Cloudflare Pages 連 repo，Root directory 填 `site`（`site/README.md`「部署」）。單位 9 前要好。
  - repo 是 public：草稿文章（`draft: true`）在 repo 看得到；commit 作者 email 公開。
