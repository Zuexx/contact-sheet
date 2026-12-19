
- 之後補修（user 2026-12-19 選 A，分支 `fix/series-rename-resume`）：第 4 條原本不修，結果是當掉後重試回 `Taken`、多一個刪不掉的空主題。改成改代號前先寫一張記事 `site/src/data/.tmp-series-rename.json`（`{from, to, name}`，`.gitignore` 的 `site/src/data/.tmp-*` 已經擋掉，不會發布），三步做完才刪。記事還在就代表有一次改代號沒做完，`series::finish_rename` 照記事把它做完：新代號不在就插在舊代號下一格（名稱用記事的、封面跟舊的）→ 還在舊代號的照片改成新代號 → 拿掉舊代號 → 刪記事；每一步都可以重跑。誰來做完：開 repo 時的 `clean_leftovers`（算一件收拾），還有 `create`／`rename`／`set_cover`／`assign` 拿到鎖後先做（app 沒當掉、只是寫檔失敗時，下一次操作就收乾淨）。重試同一次改名（舊→新）時先做完、再當成新代號的改名稱，不回 `Taken`、也不回 `NotFound`。記事讀不了（寫到一半當掉）或內容不合法就刪掉、什麼都不改：記事寫完前還沒動任何東西。不靠「同名就當續做」，兩個剛好同名的不同主題不會被合併。`RenameStep` 多 `Marked`（寫完記事）和 `Removed`（拿掉舊代號、還沒刪記事）。測試：`opening_the_repo_finishes_a_rename_cut_off_at_any_step`、`trying_the_same_rename_again_finishes_it_instead_of_saying_taken`、`another_rename_first_finishes_the_cut_off_one`、`a_torn_rename_note_is_dropped_and_changes_nothing`（四個步驟各當掉一次）。# 生成圖依主題分組 Implementation Plan

**Goal:** `/renders/` 從 27 張平鋪改成「一個主題一格封面」（像 Bodies），點進去是主題頁 `/series/<slug>/`；單張頁網址不變，← → 和格號在主題內。app 的生成圖編輯欄可以選主題、建新主題、改名、設主題封面，匯入視窗整批套用。

**Spec:** `docs/specs/2026-12-19-render-series-design.md`（user 2026-12-19 定案），小樣 `design/series.html`（user 選 A 下拉選單）。

**Architecture:** 主題清單是新的內容檔 `site/src/data/series.json`（`[{slug, name, cover?}]`），照片 JSON 多一個選填 `series`。兩邊各只有一個入口：
- 後端新模組 `src-tauri/src/photo/series.rs` 讀寫 `series.json`，所有會動到主題的寫入（選主題、建立、改名、封面、移除照片、匯入）都拿 store 的同一把鎖 `one_writer()`，每個檔各自 `.tmp-` 再 rename。
- 網站新純函式模組 `site/src/lib/series.ts` 把 renders 分組（排序、封面、隱藏空主題、Unknown 最後），頁面只負責畫。`photo-audit` 多收一份 `series.json` 文字。
- `series.json` 加進發布範圍：`CONTENT_PATHS`、`.github/content-paths`、`test.yml` `paths-ignore`、`scripts/changes.ts`、pre-commit hook 都要認得「一個檔案」，不只資料夾。

## 已查過的前提（2026-12-19 讀程式）
1. `PhotoRecord` 沒有 `deny_unknown_fields`：舊 app 讀到帶 `series` 的 JSON 不會報錯，但 `update_text`／`update_focus` 寫回時**會把 `series` 弄丟**。所以 Rust 的 `series` 欄位要和「替 25 張標 `taiwan`」在同一個單元進 main，不能等後端單元。
2. `publish.rs` 的 `is_content` 用 `strip_prefix(dir)` 再要求 `/`，只認資料夾；`scripts/changes.ts` 的 `contentOnly`（`${dir}/` 前綴）和 `.githooks/pre-commit`（`"$dir"/*`）也一樣。只把 `site/src/data/series.json` 加進清單，這三處都會把它當成範圍外：發布視窗把它列在「範圍外的檔案」、`commit --only` 不提交它（反目標「漏發 `series.json`」）。三處都要加「完全相同」的比對。`present_content_paths` 用 exists／`ls-files`，檔案也能用，不用改。
3. `unpublished_ids` 只看 `site/src/data/photos/` 和 `site/public/photos/`，`series.json` 不會被誤認成照片 id。
4. `commitMessage.ts` 的 `tally` 把「只有 JSON 改、沒有圖」的照片算成 `captions`（「更新 N 則說明」）。只改主題的照片也會落在這裡。
5. `Candidate`（`scan_import` 的結果）沒有「是不是生成圖」的資訊，匯入視窗現在不知道批次裡有沒有生成圖。`process::identify` 已經會讀 PNG 的 `prompt` 區塊（`Shot::of(Some(&render), None)`），加一個 `render: bool` 不用多讀檔。
6. `commit_photo_with` 的 Replace 會從舊 JSON 帶過 title／caption／focus，`series` 也要帶。
7. 「已發布」：文章是 `git ls-tree refs/remotes/origin/main`（`posts.rs`）。主題的網址鎖用 `git show refs/remotes/origin/main:site/src/data/series.json` 讀出代號；沒有這個 ref 或沒有這個檔＝沒有已發布的代號。
8. 網站 `photos.ts` 用 `import.meta.glob`，`node:test` 測不到；分組邏輯要放在不 import 它的 `site/src/lib/series.ts`（照 `render.ts` 的 `splitRenders` 的做法）。
9. 現有 27 張生成圖：25 張標題是「縣市·地點」，另外 `85f277d5`（紅凜）、`93f63cb2`（Ronin, Lo-fi）留 Unknown。main 工作目錄另有 user 沒提交的 `2cd87921-…`、`c0bbd797-…` 兩個 JSON，都不是生成圖，不要動。

## 做法比較

### 匯入時怎麼知道批次裡有生成圖、主題怎麼套
| 做法 | 好 | 壞 |
|---|---|---|
| A. `Candidate::New`／`Duplicate` 多 `render: bool`；`run_import(jobs, series)`，後端寫入時只對生成圖套 **選這個** | 視窗打開就知道要不要顯示選單；主題和照片 JSON 一次寫進去，不會有「匯入了但主題沒套上」 | 動到 import 的型別和 bindings |
| B. 匯入完拿 `Done` 事件的 id，前端再一張一張 `set_series` | 不動 import | 匯入中途失敗或取消時，一部分套了一部分沒套；選單要等匯入完才知道顯示不顯示 |

### 改網址（還沒發布）時照片 JSON 怎麼跟著改
| 做法 | 當掉後的樣子 |
|---|---|
| A. 先改 `series.json` 再改照片 | 照片指到已經不存在的舊代號 → 網站建置失敗 |
| B. 先改照片再改 `series.json` | 照片指到還不存在的新代號 → 建置失敗 |
| C. `series.json` 先**加**新代號（舊的保留）→ 逐張改照片 → 再拿掉舊代號 **選這個** | 任何一步當掉都是合法狀態：兩個代號都在，舊的可能變空（網站和選單會藏起來），再改一次就收乾淨 |

### 主題清單怎麼給前端
| 做法 | 好 | 壞 |
|---|---|---|
| A. `list_photos` 的 `Library` 多 `series` 和 `published_series` **選這個** | 匯入、移除、發布後本來就會重讀 `Library`，主題不會舊 | `list_photos` 多跑一次 `git show` |
| B. 另一個指令 `list_series` | 分開 | 前端要記得兩個一起重讀，容易漏 |

每個改主題的指令也回傳新的主題清單，前端直接換掉，不用整個重讀。

### 只改主題的照片在 commit 訊息怎麼算
沿用 `tally`：只改主題的照片照樣算「更新 N 則說明」，`series.json` 有變時再加「更新主題」。要分清楚得讀 diff 內容，不值得。

## 資料形狀

### 內容檔
`site/src/data/series.json`（陣列，順序是建立順序；網站自己排序，不靠檔案順序）：
```json
[
  {
    "slug": "taiwan",
    "name": "台灣各縣市"
  }
]
```
`cover` 選填，沒設就不寫。檔案不存在＝沒有主題。寫法和照片 JSON 一樣：`serde_json::to_string_pretty`＋`"\n"`。

照片 JSON：`series` 選填，放在最後（`focus` 後面），沒有就不寫，其他欄位的 bytes 不變。

### 後端
- `photo/record.rs`：`PhotoRecord.series: Option<String>`，`#[serde(default, skip_serializing_if = "Option::is_none")] #[specta(optional)]`（單元 1）。
- `photo/series.rs`（單元 2）：
  ```rust
  #[derive(Serialize, Deserialize, specta::Type, Clone, Debug, PartialEq)]
  pub struct Series { pub slug: String, pub name: String,
      #[serde(default, skip_serializing_if = "Option::is_none")] #[specta(optional)] pub cover: Option<String> }

  #[derive(Serialize, specta::Type, Debug, thiserror::Error)]
  #[serde(tag = "kind")]
  pub enum SeriesError {
      BadSlug, Reserved, Taken, EmptyName, Locked,      // 網址：格式、unknown、重複、已發布
      NotFound { slug: String },                         // 主題不存在
      NotRender, NotInSeries,                            // 相機照片、封面不在這個主題
      Store { message: String },                         // 其他 I/O、JSON
  }

  pub fn read(paths: &RepoPaths) -> Result<Vec<Series>, StoreError>;          // 檔案不存在 → 空
  pub fn published(root: &Path) -> Vec<String>;                               // git show origin/main:…
  pub fn create(paths, slug, name) -> Result<Vec<Series>, SeriesError>;
  pub fn rename(paths, root, slug, name, new_slug) -> Result<Vec<Series>, SeriesError>;
  pub fn set_cover(paths, slug, id: Option<String>) -> Result<Vec<Series>, SeriesError>;
  pub fn assign(paths, id, series: Option<String>) -> Result<Assigned, SeriesError>; // Assigned { record, series }
  ```
  - 網址規則和文章一樣：`^[a-z0-9]+(-[a-z0-9]+)*$`、最長 200；`unknown` 保留。名稱 trim 後不能空。
  - `assign`：照片要有 `render`；代號要在清單裡（`None`＝Unknown）；先寫照片 JSON，這張是原本主題的封面時再拿掉那個 `cover`（反過來當掉的話是 `cover` 指到別主題的圖，網站會改用最新一張，無害）。
  - `RepoPaths` 多 `series_json`（`site/src/data/series.json`）和 `series_tmp`（`site/src/data/.tmp-series.json`）。`clean_leftovers` 刪 `series_tmp`。`.gitignore` 加 `site/src/data/.tmp-*`。
- `store.rs`：`commit_photo_with` 的 Replace 帶過 `series`；`remove_photo` 在同一把鎖裡拿掉指到這張的 `cover`；`commit_photo` 多一個參數 `series: Option<&str>`（只在 `processed.record.render` 是 `Some` 時寫進去；`None` 時 New 不寫、Replace 留舊的）。
- `photo/import.rs`：`Candidate::New { source, render: bool }`、`Duplicate { source, id, imported, render: bool }`；`run(…, jobs, series: Option<String>)`，開始前確認代號存在。
- `commands.rs`：`Library` 多 `series: Vec<Series>`、`published_series: Vec<String>`；新指令 `create_series`、`rename_series`、`set_series_cover`、`set_series`（回 `Assigned`），錯誤型別 `SeriesError`；`run_import` 多 `series: Option<String>`。
- `publish.rs`：`CONTENT_PATHS: [&str; 4]`，多 `site/src/data/series.json`；`is_content` 認「完全相同」或「`dir/` 開頭」（單元 1）。

### 前端
- `src/series.ts`（純函式，vitest）：
  ```ts
  export const UNKNOWN = "unknown";
  export type SeriesProblem = "invalid" | "reserved" | "taken" | "locked" | null;
  export function seriesSlugProblem(slug: string, taken: readonly string[], published: readonly string[], current?: string): SeriesProblem;
  export interface MenuItem { slug: string | null; label: string; count: number }
  export function seriesMenu(series: readonly Series[], photos: readonly Photo[], current: string | null): MenuItem[];
  export function isCover(series: readonly Series[], photo: Photo): boolean;
  export function batchHasRenders(candidates: readonly Candidate[], choices: Record<string, Choice>): boolean;
  ```
  - 網址輸入用 `postSlug.ts` 的 `tidySlugInput`（大寫轉小寫、空白和 `_` 轉 `-`），不自動從名稱產生。
  - 選單：有張數的主題（依名稱）、目前這張的主題（就算只剩它自己）、Unknown、「＋ 新主題…」。張數 0 的不列。
- `src/components/SeriesPicker.tsx`：編輯欄裡生成圖才有，說明欄下面。下拉選單＋「改名…」＋「設為主題封面／主題封面 ✓」；「＋ 新主題…」展開名稱、網址（提示 `/series/<網址>/ · 發布後不能改`）、取消／建立。選了立刻存（照 `FocusPicker`：`then(onSaved, setError)`，錯誤「沒有存到：…」）。
- `src/components/ImportDialog.tsx` 的 `Review`：批次有要匯入的生成圖時，動作列上面多一個主題選單（預設 Unknown，也有「＋ 新主題…」）；`api.run(series)`。
- `src/commitMessage.ts`：`SERIES = "site/src/data/series.json"`，`Tally.series: boolean`，訊息多「更新主題」，`pendingCount` 算一項。

### 網站
- `site/src/lib/photos.ts`：`Photo.series?: string`；`export const seriesList = groupSeries(renders, seriesJson)`（`import seriesJson from '../data/series.json'`，檔案不存在時建置會失敗，所以單元 1 一定提交一份）。
- `site/src/lib/series.ts`（純函式，`node:test`）：
  ```ts
  export interface SeriesEntry { slug: string; name: string; cover?: string }
  export interface Group<T> { slug: string; name: string; cover: T; list: T[] }  // list 新到舊
  export function groupSeries<T extends { id: string; taken: string; series?: string }>(renders: readonly T[], entries: readonly SeriesEntry[]): Group<T>[];
  export function dateRange(list: readonly { taken: string }[]): string;  // "2026.12.16 – 2026.12.19"，同一天只寫一次
  ```
  - 排序：每組最新一張的 `taken` 新到舊；Unknown（沒有 `series` 的）永遠最後、名稱「Unknown」、代號 `unknown`；沒有圖的主題不出現；沒有 Unknown 圖時沒有 Unknown 組。
  - 封面：`cover` 指到這組裡的圖就用它，否則用最新一張。
- 頁面：
  - `pages/renders/index.astro`：一組一格 `Cell`（`href=/series/<slug>/`、`photo=cover`、`title=name`、片邊 `frame` 是兩碼序號、`meta` 是「N renders」）。頁首「Renders」＋「N series · M renders」。
  - `pages/series/[slug].astro`（新）：照 `cameras/[slug].astro`。頁首名稱、「N renders · 日期範圍」；格子新到舊、格號 `0001` 起，連到 `/renders/<id>/`。
  - `pages/renders/[id].astro`：`getStaticPaths` 走 `seriesList`，`newer`／`older`／`index` 在組內，多傳 `home: { href: '/series/<slug>/', label: name }`。
  - `components/SingleFrame.astro`：`Props` 多選填 `home`，有給就用，沒給維持現在的判斷（`/photos/` 不受影響）。
- `lib/photo-audit.ts`：`OPTIONAL_FIELDS` 加 `series`；`PhotoFiles` 多 `series: string | null`（`series.json` 的文字，沒有檔案是 `null`）。新檢查：`series.json` 是陣列、每項只有 `slug`／`name`／`cover`、`slug` 合格式而且不是 `unknown`、不重複、`name` 是非空字串、`cover` 是字串；照片的 `series` 是字串、只在有 `render` 的照片上、找得到代號。`cover` 指到哪張不檢查（網站會改用最新一張，規格定的）。`scripts/verify-photos.ts` 讀 `src/data/series.json`。

## 單元（一個單元一個 PR，照順序）

每個單元：worktree `contact-sheet/.claude/worktrees/<名稱>`、分支 `feat/<名稱>`；worktree 先 `pnpm install --frozen-lockfile`；先寫會紅的測試 → 實作 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny` 全過、`pnpm e2e:browser` 全過、動到網站時 `cd site && npm ci && npm run check` → 更新 PLAN.md「目前進度」→ commit（`git commit -F <檔>`，`run_in_background`）。標「審查」的單元 commit 後**不開 PR**，交給獨立審查 session（Home pstack「拷問改動」），修完審查再開 PR。介面文字全部 `tr()`，`en.ts` 補英文；後端訊息 `tr!`／`trf!`。Windows 上 cargo 要 `VCPKG_ROOT=C:/vcpkg VCPKGRS_DYNAMIC=1 CARGO_TARGET_DIR=D:/Labs/ai-projects/contact-sheet/src-tauri/target`。網站的測試資料放暫存 `site/` 複本，不要放進 repo 的 `site/src/data/photos/`。

### 1. `series-site`：網站、資料、發布範圍
- 網站：`site/src/lib/series.ts`(+`series.test.ts`)、`photos.ts`、`photo-audit.ts`(+test)、`scripts/verify-photos.ts`、`pages/renders/index.astro`、`pages/renders/[id].astro`、新 `pages/series/[slug].astro`、`components/SingleFrame.astro`。
- 資料：`site/src/data/series.json`（`taiwan`／台灣各縣市，沒有 `cover`）；25 張「縣市·地點」的 JSON 加 `"series": "taiwan"`。用一次性的 node 腳本（不提交）照 id 清單改；改完 `git diff --stat` 每個檔都是 +1／-1（前一行多逗號），`git diff` 裡除了這兩行沒有別的變化。紅凜、Ronin, Lo-fi 不動。
- app：`record.rs` 的 `series` 欄位＋`pnpm bindings`（理由見「前提 1」）；`store_tests` 加「帶 `series` 的 JSON 改標題、改焦點後 `series` 還在、其他 bytes 不變」。
- 發布範圍：`publish.rs` `CONTENT_PATHS` 4 項＋`is_content`；`.github/content-paths` 加一行；`test.yml` `paths-ignore` 加 `site/src/data/series.json`；`scripts/changes.ts` `contentOnly` 認完全相同；`.githooks/pre-commit` 的 `case` 加 `"$dir"`；`.gitignore` 加 `site/src/data/.tmp-*`。
- 測試：
  - `node:test` `series.test.ts`：排序（最近一張新的在前、Unknown 最後就算它最新）、空主題不出現、沒有 Unknown 圖時沒有 Unknown 組、`cover` 有設／沒設／指到別組的圖／指到不存在的 id、組內新到舊、`dateRange` 一天和多天。
  - `node:test` `photo-audit.test.ts`：相機照片帶 `series`、代號找不到、`series` 不是字串、`series.json` 不是陣列／有多的欄位／`slug` 格式錯／`unknown`／重複／`name` 空／`cover` 不是數字、`series.json` 不存在而照片有 `series` → 各一條錯誤；正常的通過。
  - Rust `publish_tests`：`content-paths` 和 `CONTENT_PATHS` 一致（原本那個）、`test.yml` 的 `paths-ignore` 一致（原本那個）、`is_content("site/src/data/series.json")` 是、`site/src/data/series.json.bak`／`site/src/data/series.jsonx`／`site/src/data/cameras.json` 不是；`publish_git_tests`：只改 `series.json` 時 `state().outside` 是空的、`commit` 把它提交進去、`HANDOFF.md` 沒被帶進去。
  - `scripts/changes.test.ts`、`githooks.test.ts`：只改 `series.json` 算純內容、`series.jsonx` 不算；測試名稱「三個資料夾」改掉。
- 網站實測（暫存 `site/` 複本，`npm run build` 後看 `dist`）：`/renders/` 兩格（台灣各縣市 25、Unknown 2，台灣各縣市在前：它最新一張 `310b12f8` 是 12-19 11:53，比 Unknown 最新的紅凜 12-19 00:46 新，但 Unknown 不管多新都放最後）；`/series/taiwan/` 25 張 `0001`–`0025`；`/series/unknown/` 2 張；`/renders/<id>/` 27 頁都在（反目標「舊網址失效」：建置前後 `dist/renders/*/index.html` 的檔名清單一樣）、← → 不跨主題、中間連結到主題頁；`/photos/`、`/cameras/` 的 HTML 和改之前一樣（反目標「生成圖漏進 Frames／Bodies」）。
- e2e：不用新增（app 介面沒變）；`pnpm e2e:browser` 照樣全過。
- 不審查：網站和發布範圍的改動小、測試直接鎖住反目標。

### 2. `series-store`：後端（審查）
- `photo/series.rs`(+`series_tests.rs`)、`store.rs`（Replace 帶 `series`、`remove_photo` 拿掉封面、`commit_photo` 的 `series` 參數、`clean_leftovers`、`RepoPaths`）、`import.rs`（`Candidate.render`、`run` 的 `series`）、`commands.rs`、`ipc.rs`／`lib.rs` 註冊指令、`tests/bridge.rs`、`pnpm bindings`。前端只改到能編過（`run_import` 先傳 `null`、`Candidate` 新欄位不用）。
- Rust 測試：
  - `create`：寫出的 `series.json` bytes 正好是範例那樣；格式錯、`unknown`、重複、名稱空白各回對的錯誤，檔案不變；檔案不存在時建立。
  - `rename`：只改名稱；沒發布時改代號，照片 JSON 的 `series` 跟著改、`cover` 跟著搬、其他照片和其他欄位 bytes 不變；已發布（測試 repo 的 `origin/main` 有這個代號）時改代號回 `Locked`、只改名稱可以；在「加新代號」和「拿掉舊代號」之間注入失敗 → 兩個代號都在、照片全部合法（`commit_photo_with` 那種失敗注入）。
  - `assign`：相機照片回 `NotRender`；不存在的代號回 `NotFound`；`None` 拿掉欄位；這張是原本主題的封面時 `cover` 一起拿掉、別的主題的 `cover` 不動；照片 JSON 除了 `series` bytes 不變。
  - `set_cover`：不在這個主題的照片回 `NotInSeries`；`None` 拿掉；`unknown` 回 `NotFound`。
  - `remove_photo`：封面那張被移除後 `cover` 沒了；被文章擋下時 `series.json` 不變。
  - Replace：帶 `series` 的生成圖重新匯入後 `series` 還在；匯入時給了主題就換成新的。
  - `import`：`scan` 的 PNG 生成圖 `render: true`、JPEG 是 `false`；`run(…, Some("taiwan"))` 只有生成圖寫 `series`；代號不存在時整批不跑、回錯誤。
  - `published`：沒有 `origin/main`、`origin/main` 沒有 `series.json`、檔案壞掉 → 空；有 → 代號。
  - 原子寫入：`.tmp-series.json` 留著時 `clean_leftovers` 刪掉；同時從兩個執行緒 `assign` 和 `create` 不會互相蓋掉（拿同一把鎖）。
  - bridge：新指令各一條（`tests/bridge.rs`）。
- 審查重點：每一步之間當掉的狀態是不是網站建置得過（反目標「其他 JSON bytes 變了」「舊網址失效」）；改代號時照片 JSON 有沒有漏改或改到別的欄位；鎖有沒有重入（`remove_photo` 裡再拿鎖會卡死）；`git show` 的參數（代號來自檔案內容，不能變成 git 參數）；`published` 在 shallow clone、沒有 remote、Windows 換行時；Replace 和 `assign` 同時跑。

### 3. `series-ui`：app 介面
- `src/series.ts`(+test)、`src/components/SeriesPicker.tsx`、`EditPanel.tsx`（生成圖才放）、`ImportDialog.tsx`＋`src/hooks/useImport.ts`（`run(series)`）、`src/hooks/useLibrary.ts`（`series`、`publishedSeries`，指令回傳的清單直接換掉）、`src/commitMessage.ts`(+test)、`src/locales/en.ts`、`src/styles/app.css`。樣子照小樣 A（`design/series.html`）。
- vitest：
  - `series.test.ts`：網址輸入整理（`Taiwan Cities` → `taiwan-cities`）；`seriesSlugProblem`（格式、`unknown`、重複、已發布時改代號是 `locked`、沒發布時可以、和自己一樣不算重複）；`seriesMenu`（張數、空主題不列、目前這張的主題就算只剩它也列、Unknown 和「＋ 新主題…」在最後）；`isCover`；`batchHasRenders`（只算選了新增／取代的生成圖，略過的不算）。
  - `commitMessage.test.ts`：只有 `series.json` 變 → 「更新主題」；和照片一起變 → 兩段都有；`pendingCount` 算一項。
- e2e 新流程 `series`（截圖給 user 看觀感）：匯入兩張生成圖，在匯入視窗建新主題 `posters`（網址欄打 `Posters` 變 `posters`）→ 格狀點第一張，編輯欄主題是「Posters（2）」→ 改到另一個主題（先建好的測試主題）→ 設為主題封面、顯示「主題封面 ✓」、再按一次拿掉 → 改名 → 發布視窗檔案列表有 `site/src/data/series.json`、commit 訊息有「更新主題」。另外：相機照片的編輯欄沒有主題欄；批次沒有生成圖時匯入視窗沒有主題選單；已發布的主題改名時網址欄唯讀（本機 bare repo 推一次 `origin/main`）。
- 不審查：後端規則都在單元 2 審過，這個單元是介面。

## 和規格不一樣、agent 決定的地方（user 沒逐項確認）
- 匯入的主題選單預設 Unknown 的意思是「不指定」：新匯入的生成圖沒有 `series`，**取代**已經有主題的生成圖時保留原本的主題（不是改成 Unknown）。
- 改網址（沒發布）照「先加新代號、改照片、再拿掉舊代號」做；當掉時可能留下一個空的舊代號，網站和選單會藏起來，`series.json` 裡看得到。
- Rust 的 `series` 欄位提前到單元 1（不然單元 1 合進去後，用 app 改標題會把 `series` 弄丟）。
- 只改主題的照片在 commit 訊息照樣算「更新 N 則說明」，另外加「更新主題」只在 `series.json` 有變時。
- 主題清單放進 `list_photos` 的 `Library`，不另開 `list_series`。
- `/renders/` 每格片邊的格號是主題的兩碼序號（`01`、`02`…，Unknown 也照順序編），`meta` 是「N renders」。

## 實作完和上面寫的不一樣的地方

### 1. `series-site`
- 完全相同的比對三處用同一條規則：「等於清單裡的路徑，或在它底下」，不分清單裡的是檔案還是資料夾（`is_content`、`contentOnly`、pre-commit `"$dir"|"$dir"/*`）。所以原本 `changes.test.ts`「`site/src/data/photos` 本身不算」那一條拿掉、換成 `site/src/data/photos.json` 不算；計畫寫的 `series.json/x` 不算也沒放。git 裡同一個路徑不會同時是檔案又是資料夾，這兩種情況不會出現。
- `test.yml` 的 `paths-ignore` 一致性測試：資料夾照舊比 `<dir>/**`，檔案（repo 裡 `is_file()`）比它自己。
- `commit_photo_with` 的 Replace 帶過 `series` 提前到這個單元（`store_tests::replace_keeps_the_series`）：和前提 1 一樣，不帶的話這個單元合進去後、單元 2 之前，用 app 取代一張已標主題的生成圖會把主題弄丟。單元 2 的 `commit_photo(…, series)` 照計畫做，`None` 時 Replace 留舊的已經是這個行為。
- 主題頁格號是主題內四碼、最舊的是 `0001`（和原本 `/renders/` 平鋪時一樣新到舊排、編號由舊到新）；`/renders/` 標題列改成「N series · M renders · ComfyUI」，主題頁「N renders · 日期範圍」。
- `SingleFrame.astro` 多一個選填 `home`（中間那個連結），照片頁不傳就照舊連 `/photos/`。
- 25 張照片 JSON 原本是 CRLF，標主題時照原檔換行寫（`git diff --numstat` 每檔 `2 1`）。
- 網站實測多做一步：在暫存複本分別建置 `origin/main` 和這個分支，`dist/photos`、`dist/cameras`、`dist/index.html` 完全一樣，`dist/renders/` 底下 27 個 id 資料夾清單一樣，多出來的只有 `dist/series/`。

### 2. `series-store`
- `rename` 的簽名是 `rename(paths, slug, name, new_slug)`，不另傳 `root`（`RepoPaths::root()` 已經有）。失敗注入用 `rename_with(…, hook)`，在「新代號加進去」和「照片改完」兩個點各注入一次。
- 改代號時新代號插在舊代號的下一格（不是放最後），封面一起帶過去；拿掉舊代號後清單順序和改之前一樣。當掉後兩個代號都在、照片全部合法；（當掉後重試回 `Taken` 的問題後來修了，見下面「修審查」第 4 條後的「之後補修」。）
- 鎖重入寫不出來：`store::edit_while_writing(&writing, …)` 要傳鎖的 guard 進去，`series.rs` 和 `remove_photo` 都在同一把鎖裡呼叫它和 `series::drop_cover(&writing, …)`，沒有會自己拿鎖的版本可以誤用。
- `commit_photo` 在鎖裡檢查代號存在（不存在回新的 `StoreError::NoSeries`），所以匯入途中主題被改名也不會寫出指到不存在代號的照片；`import::run` 開始前也先查一次，整批不跑。`run` 改成回 `Result<ImportSummary, StoreError>`。相機照片給了 `series` 一律忽略。
- `scan` 要知道是不是生成圖，`process.rs` 多 `identify_kind`（回 `(Origin, bool)`），`identify` 包它。
- 照片 JSON 和 `series.json` 都照原檔換行寫（原本是 CRLF 就寫 CRLF；新檔 LF），和單元 1 標 25 張一樣，免得 Windows 上改一個欄位整檔都變。
- `published` 先 `git rev-parse --verify -q refs/remotes/origin/main`，再 `git show refs/remotes/origin/main:site/src/data/series.json`，兩個參數都是常數，代號不會進 git 參數；任何失敗（沒有 remote、shallow 沒抓到、檔案壞掉）都當空的。
- `PhotoId::checked` 改 `pub(crate)`，給 `series.rs` 驗 `assign`／`set_cover` 傳進來的 id。
- 測試放在新的 `series_tests.rs`（20 條，含 `remove_photo`、Replace、`clean_leftovers`、同時 `assign`＋`create` 20 輪），`store_tests.rs` 只跟著改簽名；import 多兩條（生成圖才寫 `series`、代號不存在整批不跑），bridge 多一條（四個指令＋`Library.series`／`published_series`）。
- 修審查（`.decisions/audit-series-store.md`，4 條：修 3、不修 1），每條先寫會紅的測試：
  1. 名稱只有 U+FEFF 時 Rust `trim` 不去、網站 JS `trim()` 會去，`create`／`rename` 成功但網站建置失敗。`shown_name` 改成去掉 White_Space 和 U+FEFF（JS `trim()` 的範圍，另外 U+0085 Rust 也去，比網站嚴，不會讓建置失敗）。測試 `names_are_trimmed_like_the_site_so_a_byte_order_mark_alone_is_empty`。
  2. `series.json` 壞掉（合併衝突標記等）時 `list_photos` 整個 500、訊息說「照片 JSON 格式不對」。改成：新的 `StoreError::SeriesJson`，訊息寫明 `site/src/data/series.json`；`list_photos` 照樣回照片，`series` 空、新欄位 `Library.series_error` 帶訊息（`unreadable` 的作法）。寫入（`create` 等）還是先讀檔，壞掉就回錯誤、不覆蓋。`series_error` 在畫面上怎麼顯示留給單元 3。測試 `a_broken_series_file_is_named_in_the_error`、bridge `a_broken_series_file_still_lists_the_photos_and_names_the_file`（舊程式 500）。
  3. Replace 匯入換到別的主題時舊主題的封面沒拿掉。`commit_photo_with` 寫完後，原本有主題而且換了，就在同一把鎖裡 `drop_cover`；`series.json` 寫不了只記 log（照片已經寫好，網站封面退回最新一張也建置得過）。測試 `replace_into_another_series_drops_the_old_cover`、`replace_into_the_same_series_keeps_its_cover`。
  4. 不修：改代號當掉後重試回 `Taken`、留下空的新主題。審查建議的「新代號已在、名稱和封面一樣就當續做」會把兩個本來就不同、剛好同名又都沒封面的主題悄悄合併（名稱不唯一、沒封面很常見），比多一個空主題糟。當掉的窗口只有兩次本機寫檔之間；每個中間狀態網站都建置得過；空主題網站不顯示，單元 3 的介面可以改名；沒改到的照片可以 `assign`。

### 3. `series-ui`
- 前端純函式都在 `src/series.ts`：`seriesSlugProblem`、`seriesMenu`、`isCover`、`batchHasRenders`、`moveSeries`、`SeriesBook`（清單、已發布代號、錯誤、`saved`／`renamed`）。網址輸入整理沿用 `postSlug.ts` 的 `tidySlugInput`，沒有另寫。
- 新建和改名共用一個表單 `SeriesForms.tsx` 的 `SeriesForm`（編輯欄和匯入視窗都用），錯誤訊息 `seriesErrorText` 照 `SeriesError` 的種類寫人話；已發布時網址欄唯讀、提示「已經發布，網址不能改」。
- 「改名…」是封面那一列的按鈕（不在選單裡）；「再按一次改回最新一張」的提示放在那一列下面。
- 選單依名稱 `localeCompare` 排；張數只算生成圖（相機照片不算進 Unknown）。匯入視窗的主題選單只列名稱、不列張數；預設 Unknown（不指定）；批次裡沒有選了新增／取代的生成圖時不顯示，`run` 送 `null`。
- 改網址後照片 JSON 在後端跟著改，畫面的照片清單原本還是舊代號（e2e 抓到：選單等不到「Posters（1）」）。`useLibrary` 多 `seriesRenamed`，用 `moveSeries` 換掉記憶體裡的代號、那些照片標成待發布。
- `series_error`（`series.json` 讀不了）：選單下面紅字「讀不到主題表，先修好 series.json：〈錯誤〉」，選單停用；這時主題表是空的，照片已經指的代號照樣顯示在選單（用代號當名稱，不會誤顯示成 Unknown），封面和改名那一列不出現（沒有主題資料可以改）。
- commit 訊息：`series.json` 有變時多「更新主題」（`Tally.series`）。
- e2e `series`：fixture 用 `makeRepo` 的假照片，`FakePhoto` 多 `prompt`（變生成圖）和 `series`；`e2e/repo.ts` 多 `writeSeries`／`readSeries`。流程照計畫，另外加 `series.json` 壞掉那一段。8 張截圖 user 看過說可以。
