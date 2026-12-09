# Contact Sheet 交接

## 下一個 session（2026-12-09，模型：opus）
- 目標：照計畫實作 app 第一版的單位 1 `ci-content`（只動照片和文章的 commit，CI 5 分鐘內全綠；push `content` 時 Actions 開 PR 並自動合併；pre-commit 略過純內容的 commit）。
- 現況：計畫 `docs/plans/2026-12-09-app-v1.md` 已合進 main（PR 見 `gh pr list --state merged`）。沒有 worktree、沒有沒提交的改動。main 分支保護必要檢查：`deny`、`site`、`test (macos-latest)`、`test (windows-latest)`、`e2e-app`，`strict: false`，管理員不能略過；repo 已開 auto-merge，Actions 可開 PR、核准 PR（已驗）。
- 下一步：`/pstack 實作 docs/plans/2026-12-09-app-v1.md 單位 1`。worktree `contact-sheet/.claude/worktrees/ci-content`，分支 `feat/ci-content`。做完照 workflow 開獨立審查 session（計畫標了「審查」），審查過、CI 全過再合，接著單位 2。
- 已定案（user 2026-12-09，不要再問）：規格全部，包括計畫時 user 確認後寫回規格的兩項：相機表搬到 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- agent 決定、user 沒逐項確認（實作發現不對就停下寫明，不要默默改）：計畫裡的做法比較（縮圖走指令回傳 bytes、git 用 CLI、待發布從 git status 算、發布進度從 git＋GitHub API 推）。
- 注意：
  - matrix job（`test`）不能用 job 層 `if` 略過，否則回報名稱不是 `test (macos-latest)`，必要檢查會卡住；計畫寫了改用 step 層 `if`。
  - `content` 分支真的跑一次要 push 到 public repo 並自動合進 main，是對外動作：留到單位 9 user 第一次真的發布時一起驗，不要自己推 `content`。
  - pre-commit 目前跑 `pnpm check`，單位 1 改成純內容 commit 略過；`scripts/githooks.test.ts` 要加案例。
  - 等 user：Cloudflare Pages 連 repo，Root directory 填 `site`（`site/README.md`「部署」）。單位 9 前要好。
  - repo 是 public：草稿文章（`draft: true`）在 repo 看得到；commit 作者 email 公開。
