# Contact Sheet 交接

## 下一個 session（2026-12-09，模型：opus）
- 目標：做單位 2 `photo-process`（照片處理核心，Rust），計畫 `docs/plans/2026-12-09-app-v1.md`「2. photo-process」。標「審查」：做完開獨立審查 session。
- 現況：單位 1 `ci-content` 已合進 main（含審查發現的修正：push main 一律全測，比較範圍由 `scripts/changes.ts` 的 `diffScope` 決定，CI step 只跑 `node scripts/changes.ts`）。PR 的 Windows CI 抓到審查捨棄的 CRLF 問題（autocrlf 讓 `.github/content-paths` 變 CRLF，hook 認不得），hook 已去掉 `\r` 並補測試。
- 下一步：開 worktree `contact-sheet/.claude/worktrees/photo-process`、分支 `feat/photo-process` → 照計畫先寫失敗的測試（`process_tests.rs`）→ 實作 → `pnpm build && pnpm lint && pnpm test && pnpm test:rust && pnpm deny` 全過 → 交給獨立審查 session。
- 已定案（user 2026-12-09，不要再問）：規格全部；相機表搬 `site/src/data/cameras.json`；移除照片時文章裡出現 id 字串就擋。
- agent 決定、user 沒逐項確認：計畫裡的做法比較（縮圖走指令回傳 bytes、git 用 CLI、待發布從 git status 算、發布進度從 git＋GitHub API 推）；單位 1 的 push main 一律全測（審查發現的兩個修法之一，選它因為 main 不在必要檢查路徑上、全測只多花 CI 時間）。
- 注意：
  - `content` 分支真的跑一次是對外動作，留到單位 9 user 第一次發布時一起驗，不要自己推 `content`。`gh pr merge --auto` 時機、純內容 5 分鐘內全綠也在那時驗。
  - actionlint 沒跑過（安裝被 auto mode 擋）。
  - 等 user：Cloudflare Pages 連 repo，Root directory 填 `site`（`site/README.md`「部署」）。單位 9 前要好。
  - repo 是 public：草稿文章（`draft: true`）在 repo 看得到；commit 作者 email 公開。
