# contact-sheet

zuexx 的照片與文字網站。Astro 靜態網站，GitHub ＋ Cloudflare Pages（push 到 main 自動部署）。日常流程和結構見 README.md。

## 開發規則
共用的流程與規則見 Home（`../`）的 `docs/workflow.md` 和 `docs/coding-standards.md`，session 從 Home 開。這裡只寫本專案專屬的：
- 用 npm，不是 pnpm。
- 檢查：`npm run check`（`astro check` 型別＋`astro build`）。
- 本機桌面工具是 `../contact-sheet-studio`（Tauri）。照片 JSON、`public/photos/<id>/`、文章 frontmatter、`photo:<id>` 語法是兩邊的介面，改格式時兩邊一起改，規格放 studio 的 `docs/specs/`。
- 不是 Tauri 專案，不在 Home 的 `lint/sync.ts` 同步清單裡。
- grill-me 額外分支：原圖和 GPS 不能外流；Cloudflare／GitHub 免費額度；照片多（上千張）時的建置時間。

## 技術路線
- Astro 7、TypeScript strict、sharp ＋ exifr 處理照片（`scripts/photos.mjs`）

## 目前進度
- 2026-12-09 網站骨架提交：印樣首頁、文章、單張照片、機身頁、RSS、照片處理腳本。還沒有文章和照片，沒有 GitHub 遠端，沒部署。

## 待辦
- 程式裡還有註解（`global.css`、`cameras.mjs`、`rehype-photos.mjs`、`content.config.ts`），不符合 Home「不寫註解」，之後改成名稱或移到 README。
- GitHub 遠端建好後加 CI（`npm run check`）和 main 分支保護。
