# Contact Sheet

zuexx 的照片與文字：根目錄是本機桌面工具（Tauri），`site/` 是網站（Astro，部署到 Cloudflare Pages）。網站的日常流程和部署見 [`site/README.md`](site/README.md)；以下是桌面工具的開發說明。

用 Tauri 2 ＋ React ＋ TypeScript 快速開新原型專案的起點：介面中英切換、前後端測試、e2e 實測、CI 都接好了。

## 需要
- [Node.js](https://nodejs.org/) 24 與 [pnpm](https://pnpm.io/) 11
- [Rust](https://rustup.rs/)（stable）
- macOS：Xcode 命令列工具；Windows：Microsoft C++ Build Tools 與 WebView2（Windows 11 已內建）

## Windows 上從原始碼編譯
讀 iPhone 的 HEIC 照片在 Mac 用系統的 ImageIO，在 Windows 用 [libheif](https://github.com/strukturag/libheif)＋[libde265](https://github.com/strukturag/libde265)（LGPL，以 DLL 動態連結）。在 Windows 上編 app 之前要先用 [vcpkg](https://github.com/microsoft/vcpkg) 裝好，不然編不過。從 Releases 下載安裝檔的人不用做這些，DLL 已經在安裝檔裡。

```powershell
git clone https://github.com/microsoft/vcpkg C:\vcpkg
C:\vcpkg\bootstrap-vcpkg.bat -disableMetrics
C:\vcpkg\vcpkg install "libheif[core,libde265]:x64-windows"
setx VCPKG_ROOT C:\vcpkg
setx VCPKGRS_DYNAMIC 1
```

- vcpkg 要夠新：正式版 2026.10.16 和更舊的版本還沒有 `libde265` 這個選項，會報「libheif has no feature named libde265」。已經裝過 vcpkg 的話，先 `git -C C:\vcpkg pull` 再跑一次 `bootstrap-vcpkg.bat`。CI 用的是 2026-12-16 的 master（libheif 1.23.7）。
- 一定要寫 `[core,libde265]`：`core` 關掉預設功能，預設的 `hevc` 會裝 x265 編碼器（GPL）。app 只需要解碼。
- `VCPKGRS_DYNAMIC=1` 讓 `libheif-sys` 連 DLL（`x64-windows`），不設會去找靜態版。設完重開終端機。
- `pnpm tauri dev`、`pnpm test:rust` 由 cargo 找到 DLL；直接執行編好的 exe（例如 `pnpm e2e`）時，把 `C:\vcpkg\installed\x64-windows\bin` 加進 PATH。
- CI 用的 vcpkg 版本固定在 `.github/actions/libheif/action.yml`。打包時 `scripts/libheif-bundle.ps1` 把 `heif.dll`、`libde265.dll` 和授權說明 `THIRD-PARTY-NOTICES.txt` 放在 exe 旁邊（`src-tauri/tauri.libheif.conf.json`）。缺 DLL 時 app 整個打不開，所以 `release.yml` 會檢查安裝檔的內容。
- 授權：libheif、libde265 是 LGPL-3.0，沒有修改、以 DLL 附上，使用者可以換成自己編的同名 DLL。說明和授權全文在安裝目錄的 `THIRD-PARTY-NOTICES.txt`（開頭在 `src-tauri/windows/third-party-notices.txt`）。

## 啟動

```bash
pnpm install
pnpm tauri dev
```

## 常用指令

| 指令 | 用途 |
| --- | --- |
| `pnpm tauri dev` | 開發模式啟動（前端熱更新） |
| `pnpm tauri build` | 在本機打包安裝檔 |
| `pnpm build` | 型別檢查＋前端建置 |
| `pnpm test` | 前端單元測試（vitest） |
| `pnpm test:rust` | 後端測試（cargo test），含 `bindings_are_fresh`：`src/ipc/bindings.ts` 和 Rust 對不上就失敗 |
| `pnpm bindings` | 改了 Rust 指令或事件後重新產生 `src/ipc/bindings.ts`（見「前後端型別」） |
| `pnpm lint` | ESLint 和 Rust 註解檢查（規則從 Home 的 `lint/niwa/` 同步過來，不要直接改） |
| `pnpm lint:rust` | clippy，警告就算失敗 |
| `pnpm deny` | cargo-deny 檢查 Rust 套件的授權、禁用套件、來源（設定在 `src-tauri/deny.toml`；要先 `cargo install cargo-deny --locked`，不在 `pnpm check` 裡） |
| `pnpm check` | tsc、lint、前端測試、clippy 全部跑一次；pre-commit 會跑它（只動 `.github/content-paths`、`.github/docs-paths` 列的檔案時略過，CI 的測試也一樣） |
| `pnpm e2e:browser [流程] [--no-build]` | 用瀏覽器＋真的 Rust 後端跑自動化流程（Mac、Windows） |
| `pnpm e2e [流程] [--no-build]` | 在真的 app 裡跑自動化流程（只有 Windows） |
| `pnpm release [patch\|minor\|major\|X.Y.Z]` | 發版（省略＝patch），見「發版」 |

## CI

推到 main 或開 PR 時，`.github/workflows/test.yml` 會在 Windows 與 Mac 跑 `pnpm build`、`pnpm lint:rust`、`pnpm test`、`pnpm test:rust`、`pnpm e2e:browser`，`pnpm lint` 和「release build 編不進 bridge」只在 Mac 跑；`e2e-app` job 在 Windows 用真的 app 跑 `pnpm e2e`。`deny` job 在 Ubuntu 跑 `pnpm deny` 同樣的檢查，是 PR 的必要檢查。

`.github/workflows/audit.yml` 檢查漏洞：`cargo deny check advisories` 和 `pnpm audit`。每週一 01:00（UTC）排程跑，`Cargo.lock` 或 `pnpm-lock.yaml` 改動時也跑，也能手動觸發。漏洞資料庫隨時會變，所以不是必要檢查。排程、main、手動觸發的失敗會開 `dependency-audit` 標籤的 issue；同一個 job 已有開著的 issue，就在那個 issue 留言附 run 連結，不重複開。PR 上只會紅，不開 issue。

## 發版

`pnpm release [patch|minor|major|X.Y.Z]`（省略＝patch；目前是預覽版 `0.1.0-beta.0` 時 patch 得到 `0.1.0`）。流程：檢查在乾淨的 main → 跑測試 → 在 `release/vX` 分支改 `package.json`、`Cargo.toml` 的版號並提交 → 開 PR、等 CI 全過、合併 → 在合併後的提交打 tag、只推 tag。推 tag 觸發 `.github/workflows/release.yml`：GitHub Actions 打 Mac（universal `.dmg`）和 Windows（x64 `-setup.exe`）安裝檔，連同 `latest.json` 和簽章放上 Releases。說明的前半是 `docs/release-notes-header.md`，後半是上一個 tag 到這個 tag 的 commit 標題。

- 一律是正式版（不是 pre-release）：app 的自動更新讀 `https://github.com/Zuexx/contact-sheet/releases/latest/download/latest.json`，GitHub 的 `releases/latest` 不看預覽版。`scripts/release-config.test.ts` 鎖住這幾處要一致。
- 自動更新：app 開啟 5 秒後、之後每 6 小時檢查一次，有新版就在工具列顯示「新版 X」，按了看這一版的變更、下載安裝、重新開啟。檢查和安裝在 Rust（`src-tauri/src/app_update.rs`，`tauri-plugin-updater`）。
- 簽章：私鑰在 user 電腦的 `~/.tauri/contact-sheet.key`（沒有密碼），內容放在 repo secret `TAURI_SIGNING_PRIVATE_KEY`；公鑰在 `tauri.conf.json` 的 `plugins.updater.pubkey`。私鑰弄丟就不能再推更新，已安裝的 app 要手動重裝。
- 安裝檔沒有付費簽章：Mac 第一次打開要到「隱私權與安全性」按「仍要打開」，Windows 要按「仍要執行」。

## e2e

同一份流程（`e2e/flows/*.ts`，預設匯出 `async (ctx) => {…}`）有兩種跑法：

| | `pnpm e2e:browser` | `pnpm e2e` |
| --- | --- | --- |
| 平台 | Mac、Windows、CI | 只有 Windows（Mac 的 WKWebView 沒有 WebDriver）；CI 的 `e2e-app` job 會跑 |
| 前端 | Playwright 的 Chromium，`window.__TAURI_INTERNALS__` 換成接 bridge 的版本 | 真的 app（WebView2） |
| 後端 | `src-tauri/src/bin/bridge/`：真的 Rust 指令，用 Tauri 的 mock runtime 跑，資料放在暫存的 home | 真的 app |
| 截圖 | `e2e/out-browser/<流程>/` | `e2e/out/<流程>/` |

- `e2e:browser` 第一次要先 `pnpm exec playwright-core install chromium-headless-shell`。
- `pnpm e2e` 要 `cargo install tauri-driver --locked`，再把和 WebView2 **同版本**的 `msedgedriver.exe` 放到 `e2e/.bin/`。測試版用另一個 identifier（`tauri.e2e.conf.json`）編到 `src-tauri/target/e2e`。
- 原生的東西（選單、檔案對話框、視窗）瀏覽器模式碰不到：bridge 的 `native_only` 列的指令會直接回錯，對話框和 opener 由瀏覽器端假裝。
- `ctx.fake(指令, 值)` 讓某個指令回假資料（`{ $reject: 錯誤 }` 讓它失敗），只在瀏覽器模式有效，真 app 模式會自動跳過那個流程。等 git 或檔案變化用 `ctx.untilGit`，等畫面用 `s.wait`。
- 流程：`smoke`、`edit`、`modes`、`many`、`remove`、`publish`、`push-retry`（兩種模式，用 `ctx.openRepo` 打開 `e2e/repo.ts` 做的暫存 repo）、`first-run`、`import`、`publish-status`（只有瀏覽器模式：`ctx.fake` 換掉 `get_settings`、`pick_folder`、`pick_import`、`publish_progress`；`import` 開頭用 `cargo run --example make-fixtures <資料夾>` 產生帶 EXIF 的測試圖）。假照片的圖在 `e2e/fixtures/photos/`（cwebp 產生的漸層，每種 640／960／1280／2048）。
- 檔案對話框包在 Rust 指令 `pick_folder`、`pick_import` 裡（bridge 的 `native_only`），因為 shim 會先攔掉 `plugin:dialog|*`，`ctx.fake` 接不到。
- `e2e/` 裡帶 `@generated` 檔頭的檔案和 `src-tauri/src/bin/bridge/server.rs`、`server_tests.rs` 從 Home 的 `e2e-harness/` 同步過來，不要直接改；`e2e/app.ts`、`e2e/flows/`、`bridge/main.rs` 是這個專案自己的。
- `feature = "bridge"` 只給 e2e 用，`lib.rs` 的 `compile_error!` 擋住它進正式版。

## CSP

`src-tauri/tauri.conf.json` 的 `app.security.csp` 只放行 app 自己的來源和 Tauri 的 IPC：沒有 `unsafe-inline`、`unsafe-eval`，也沒有任何外部網址。`vite.config.ts` 的 `assetsInlineLimit: 0` 讓 Vite 不把小檔案轉成 `data:` URL，所以 `img-src`、`font-src` 不用放行 `data:`。

- 要載入外部資源時，只把那個網域加進對應的指令，例如頭像 `"img-src": "'self' asset: http://asset.localhost https://avatars.githubusercontent.com"`、外部 API `"connect-src": "'self' ipc: http://ipc.localhost https://api.example.com"`。不要放寬成整個 `https:`。Rust 端（reqwest 等）發的請求不受 CSP 管。
- 誰會擋：`pnpm e2e:browser` 的 bridge 把同一份 CSP 帶在 `index.html` 的回應上，流程跑完頁面有任何 CSP 違規就判失敗，訊息列出被擋的指令和網址。正式 app（含 CI 的 `e2e-app`）由 Tauri 自己套用。
- 差別：Tauri 打包時會替 `index.html` 裡寫死的 inline `<script>`、`<style>` 算雜湊加進 CSP，所以這類 inline 在正式 app 照樣會跑，**只有 `e2e:browser` 擋得到**。程式執行時才插進來的 inline script 和外部網址，兩邊都擋。
- 桌面版 `pnpm tauri dev` 直接載入 Vite 的開發伺服器，不經過 Tauri 的協定，所以開發模式**沒有** CSP（Tauri 的 `devCsp` 只在手機版開發模式生效，範本不設）。CSP 有沒有擋到東西，看 `pnpm e2e:browser`。

## log

`src-tauri/src/logging.rs` 用 tauri-plugin-log，在 `setup` 裡掛上：

| 情境 | 等級 | 寫到哪裡 |
|---|---|---|
| 開發（`pnpm tauri dev`） | debug 以上 | 終端機 |
| 正式版 | info 以上 | 系統的 log 資料夾：macOS `~/Library/Logs/<identifier>/`、Windows `%LOCALAPPDATA%\<identifier>\logs\`，檔名是 `<productName>.log` |
| `e2e:browser` 的 bridge、測試 | debug 以上 | `<--home>/logs/`，不碰開發者真的資料夾 |

- 單一檔案最多 5 MB，滿了改名封存，最多留 2 個舊檔。
- panic 時先把訊息和 backtrace 寫進 log，程式才結束（release 仍是 `panic = "abort"`）。
- 前端沒接住的錯誤（`error`、`unhandledrejection`）由 `src/main.tsx` 經 `report_frontend_error` 指令寫進同一個 log，target 是 `frontend`。Promise 拒絕的值如果是一般物件（不是 `Error`），只記類型，不記內容，因為它可能帶 token 或指令參數。
- log 一律英文，不經過 `tr`／`tr!`。不要把整個指令的參數寫進 log（可能有密碼或 token），只記需要的欄位。
- 範本沒有「打開 log 資料夾」的介面，各 app 自己決定要不要做。

## 前後端型別

前端呼叫的指令和收的事件，型別由 [tauri-specta](https://github.com/specta-rs/tauri-specta) 從 Rust 產生到 `src/ipc/bindings.ts`，不手寫 `invoke`。

- 新增指令：函式加 `#[tauri::command]` 和 `#[specta::specta]`，放進 `src-tauri/src/ipc.rs` 的 `collect_commands!`（有 `R: Runtime` 參數的寫 `hello::<$runtime>`），跑 `pnpm bindings`，前端用 `commands.<名稱>(...)`。參數和回傳的型別要 `derive(specta::Type)`。
- 新增事件：`#[derive(Serialize, Deserialize, Clone, specta::Type, tauri_specta::Event)]` 的 struct，加進 `events.rs` 的 `app_events![...]`（同時註冊給 tauri-specta 和 e2e bridge），後端 `MyEvent(..).emit(&app)`，前端 `events.myEvent.listen(...)`。
- 指令失敗時 promise 會 reject（`ErrorHandlingMode::Throw`），回傳型別就是成功的值，照一般 `try`／`catch` 處理。
- `bindings.ts` 和 Rust 對不上時 `pnpm test:rust` 失敗，提示跑 `pnpm bindings`。lint 擋 `bindings.ts` 以外的 `invoke`（`niwa/invoke-only-in-generated`）。
- `u64`／`i64` 預設不能跨 IPC（JS 的 number 放不下）。數值不會超過 2^53 的欄位加 `#[specta(type = specta_typescript::Number)]`（`Option<u64>` 就寫 `Option<specta_typescript::Number>`），會超過就改成字串。不要寫 `type = f64`：serde 會把 NaN 轉成 null，所以 `f64` 匯出成 `number | null`。
- 指令參數放不了 `#[specta(type = ...)]`（specta 沒有參數層級的覆寫）。參數要傳整數時包一層 `#[serde(transparent)] struct JsNumber(pub u64)`，手寫 `impl specta::Type` 回傳 `specta_typescript::Number` 的定義（寫法見 Kumiko 的 `src-tauri/src/ipc.rs`）。
- 只有幾個固定字串的值（例如 `"merge" | "squash"`）用 enum，不要用 `String`：每個成員加 `#[serde(rename = "...")]`，TS 就是字串聯集，傳錯值 `pnpm build` 就擋。很多個的話寫一個 `macro_rules!` 同時產生 rename 和 `as_str()`（Kumiko 的 `src-tauri/src/str_enum.rs`）。
- 指令參數名不能是 TS 保留字（`new`、`private`、`default` 等），產生的 `bindings.ts` 會編譯失敗；改成 `new_name`、`is_private` 這類名稱。
- 有 `Option` 欄位的型別，Rust 送出和收進的形狀不同（收進時欄位可以省略），specta 會產生 `X_Serialize`、`X_Deserialize` 兩個型別，`X` 是兩者的聯集。前端讀後端回傳值要用 `X_Serialize`，型別多的話開一個 `src/ipc/types.ts` 統一 `export type { X_Serialize as X } from "./bindings"`。不要用 `disable_serde_phases()` 合併：遇到只有一邊的屬性（例如 `skip_deserializing`）會失敗。
- 升版：specta、specta-typescript、tauri-specta 都還是 RC，`Cargo.toml` 用 `=` 鎖版本。2026-12-08 查過，最新發布的還是 tauri-specta rc.29；它 main 上的下一版會：
  - 拿掉 `#[specta::specta]`，指令只要 `#[tauri::command]`，型別改從 Tauri 的指令中繼資料推導，所以要 `tauri >= 2.13` 並開 `specta` feature（[tauri-specta#287](https://github.com/specta-rs/tauri-specta/pull/287)）。升版時刪掉所有 `#[specta::specta]`。
  - 參數名是 TS 保留字時自動改成安全的名稱，不用再自己避開。
  - 一個指令最多 16 個參數（原本 10 個）；`Channel<T>` 的型別改用 Rust 送出的形狀。
  - 升完跑 `pnpm bindings`，看 `bindings.ts` 的 diff 再改前端。

## 換圖示

目前用 create-tauri-app 的預設圖示。準備一張 1024×1024 的 PNG：

```bash
pnpm tauri icon path/to/icon.png
```

## 資料夾結構

```
src/                 前端：React 19 + TypeScript
  App.tsx            示範頁
  i18n.ts, lang.ts   介面語言（tr("中文") 查 locales/en.ts，用法見 docs/i18n.md）
  ipc/bindings.ts    tauri-specta 產生的指令和事件（pnpm bindings 重新產生，不要手改）
  ipc/               其他碰 Tauri API 的地方（@tauri-apps/* 只能在這裡 import）
  hooks/             useEffect 和計時器只能寫在這裡
  uncaught.ts        把沒接住的錯誤寫成英文，送進後端 log
  *.ts / *.test.ts   純邏輯與測試
src-tauri/src/       後端：Rust
  commands.rs        後端指令（tr!／trf! 讓訊息跟著語言）
  events.rs          後端送給前端的事件
  ipc.rs             tauri-specta：註冊指令和事件、bindings.ts 的產生設定
  logging.rs         log 設定和 panic hook（見「log」）
  bin/bridge/        e2e:browser 用的後端伺服器
  *_tests.rs         後端測試
e2e/                 端對端實測：flows/ 每個功能一個流程，app.ts 是這個 app 的設定
design/              介面 HTML 小樣
docs/specs, plans    規格與計畫
lint/niwa/           從 Home 同步的 lint 規則（不要直接改）
.claude/skills/      （移到 Home：../.claude/skills/）
PLAN.md, HANDOFF.md  開發規則與交接
```
