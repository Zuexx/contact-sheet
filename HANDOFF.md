# Contact Sheet 交接

## 下一個 session（2026-12-09，模型：opus）
- 目標：定出桌面 app 第一版要做什麼。
- 現況：main 含網站（`site/`）和範本產生的 app；`pnpm check`、`pnpm test:rust` 30、`pnpm e2e:browser` 4 個流程、`site` 的 `npm run check` 全過。沒有 GitHub 遠端，沒有 worktree。
- 下一步：`/grill-me`，照 PLAN.md 的「功能範圍」和「grill-me 額外分支」問，產出 `docs/specs/YYYY-MM-DD-<名稱>-design.md`；畫面決定做 `design/<名稱>.html` 小樣。
- 已定案（user 2026-12-09）：本機用 Tauri 桌面 app，網站維持 Astro ＋ Cloudflare Pages ＋ GitHub；兩者同一個 repo，Tauri 在根目錄、網站在 `site/`；名稱 contact-sheet。
- 等 user：建 GitHub 私有 repo `contact-sheet`（建好後 agent 推上去、設 main 分支保護）；Cloudflare Pages 連 repo，Root directory 填 `site`（`site/README.md`「部署」）。
