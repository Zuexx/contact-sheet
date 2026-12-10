# 文章編輯器 Implementation Plan

**Goal:** 在 app 裡寫一篇文章：填表單、打 Markdown、點照片插入、看近似預覽，用現有的發布鍵發布。

**Spec:** `docs/specs/2026-12-10-post-editor-design.md`（user 2026-12-10 定案）。沒有小樣：畫面照規格「畫面」，沿用 `design/app-main.html` 的深色、字型和元件（編輯欄、照片條、對話框）。

**Architecture:** 後端新模組 `src-tauri/src/posts.rs` 只管檔案：列出、讀、建立、存（寫前比對版本）、改名、刪除、網址鎖，全部是原始文字進出、不解析 YAML。frontmatter 的解析和寫回、網址規則、插入照片、「用在」、發布前檢查都是前端純函式（`src/post*.ts`，vitest）。預覽用和 Astro 同一套 remark 外掛，在前端轉成 React 元素。網站只改文章日期的時區格式化。

## 已實測的前提（2026-12-10，`site/node_modules`）
- Astro 7 解析 frontmatter 用 `yaml` 套件（`@astrojs/internal-helpers/dist/yaml.js`：`parseDocument(src, { customTags: ["timestamp"], merge: true, schema: "core" })`），擷取 frontmatter 的正規式是 `/(?:^﻿?|^\s*\n)(?:---|\+\+\+)([\s\S]*?\n)(?:---|\+\+\+)/`。app 用同一個套件、同一組選項，就不會「app 讀得懂、網站讀不懂」。
- `yaml` 2.9 的 timestamp 要有秒：`2026-12-10T14:30+08:00` 解析成字串，`2026-12-05`、`…T14:30:00+08:00` 解析成 `Date`。schema 的 `z.coerce.date()` 兩種都吃；`new Date("2026-12-10T14:30+08:00")` 是 `2026-12-10T06:30:00.000Z`。
- `yaml.stringify` 會自己幫 `"123"`、`"a: b"` 這類字串加引號；`yes` 在 core schema 是字串，不用引號。
- Astro 的 Markdown 預設開 `remark-gfm` 和 `remark-smartypants`（`@astrojs/markdown-remark/dist/index.js`），`site/node_modules` 裡都有，另外有 `hast-util-to-jsx-runtime`。
- Rust 的 `Cargo.lock` 已經有 `sha2 0.10`（別的套件帶進來的），直接加成依賴不會多編新的 crate。
- 網站現在沒有任何文章（`site/src/content/posts/` 是空的）。`site/docs/post-template.md` 還是舊的 id 格式（`20261202-081200-…`），要跟著改。

## 做法比較

### frontmatter 在哪裡解析
| | A. 前端 TS，用 `yaml` 套件（**選這個**） | B. Rust（`serde_yaml` 停止維護、`serde_yml` 有 RUSTSEC 公告、`saphyr` 還很新） |
|---|---|---|
| 和網站一致 | 同一個套件、同一組選項 | 不同的解析器，邊界情況（引號、timestamp、合併鍵）可能不一樣 |
| 保留未知欄位、固定順序 | `Document` API 拿得到原本的 key 順序和值 | 要自己處理 |
| 測試 | vitest，規格要求的 frontmatter 測試都是純函式 | cargo test |
| 後端要不要懂 YAML | 不用：後端只存原始文字 | 要 |

選 A。後端只看到整份文字，只有一份 YAML 實作（修根因：不讓兩個解析器各說各話）。代價是「移除照片時擋下」繼續用後端現有的「全文找 id 字串」（本來就不解析 YAML，範圍已經包含 `photos:`、`cover:`）。

### Markdown 預覽用哪個套件
| | A. `unified`＋`remark-parse`＋`remark-gfm`＋`remark-smartypants`＋`remark-rehype`＋`hast-util-to-jsx-runtime`（**選這個**） | B. `marked` | C. `markdown-it` |
|---|---|---|---|
| 和網站一致 | 和 Astro 同一個解析器、同一組外掛：段落怎麼切、「只有照片的段落」怎麼判斷都一樣 | 自己的解析器，表格、清單、斷行的邊界不一樣 | 同 B |
| 照片換成圖 | 在 hast 樹上做，和 `site/src/lib/rehype-photos.ts` 同樣的判斷 | 改 renderer，拿不到「這段是不是只有照片」 | 同 B |
| 輸出 | React 元素，不用 `dangerouslySetInnerHTML`，CSP 不用放寬 | HTML 字串 | HTML 字串 |
| 大小 | 約 100 KB（桌面 app，不在意） | 約 40 KB | 約 100 KB |

選 A。原始 HTML（Markdown 裡手寫的 `<div>`）預覽不畫，顯示成跳脫後的文字（網站會畫）。這是預覽和網站唯一刻意的差別；規格說「近似預覽」，不另外提示。

### 外部修改怎麼偵測
| | A. 內容雜湊（**選這個**） | B. 修改時間 | C. 前端把上次的全文傳回去比 |
|---|---|---|---|
| 正確性 | 內容一樣就是一樣，跟編輯器怎麼存無關 | 1 秒內兩次存檔、`git checkout`、雲端同步改 mtime 都會猜錯 | 和 A 一樣準 |
| 成本 | SHA-256，文章幾 KB，微秒級 | 最便宜 | 每次存檔 IPC 多傳一份全文 |

選 A：`version = hex(sha256(bytes))`，讀和寫都回傳新的 `version`，存檔時帶上次的 `version`，後端讀現在的檔案算雜湊，不一樣就回 `Conflict`（帶檔案現在的全文和版本，讓前端直接顯示兩個版本）。比對和寫入在同一把鎖裡，但外部編輯器不認這把鎖，「比對完、rename 前」被改的那一瞬間擋不住，可以接受。

### 新文章什麼時候建檔
前端先拿一個「還沒存在的文章」（`slug` 由 `defaultSlug` 算好、frontmatter 預設值），第一次自動存時呼叫 `create_post`（`OpenOptions::create_new`，已存在就回 `Exists`，前端換下一個 `-2` 再試）。只按「新文章」、不打字，什麼檔都不寫。

### 「用在」怎麼算
規格說判斷和「從網站移除」擋下的規則一樣，另外加 `photos:`、`cover:`。後端的 `mentions`（id 前後不是 ASCII `[A-Za-z0-9_-]`）掃的是整份檔案，已經包含 frontmatter 的 `photos:`、`cover:`。前端用同一條規則算（`src/postUse.ts` 的 `mentions`），兩邊共用一份測試案例 `src-tauri/tests/fixtures/mentions.json`（vitest 和 cargo test 都讀它），任一邊改了規則另一邊的測試就紅。

### 網站文章日期
`site/src/lib/dates.ts` 的 `fmtPostDate(date: Date, timeZone: string)`，用 `Intl.DateTimeFormat("en-CA", { timeZone, year, month, day })` 再把 `-` 換成 `.`（和 `fmtDate` 一樣顯示成 `2026.12.10`）。時區從 `site/src/data/site.json` 的 `timeZone` 讀。不 import `astro:content`，`node:test` 測得到。RSS 的 `pubDate` 照樣給 `Date`（RFC 822 本來就帶時區，不用改）。

## 資料形狀

### 後端
```rust
// posts.rs
pub struct PostName(String);   // 現有檔案：posts/ 第一層、.md 結尾、不含 / \ 、不以 . 開頭。手寫的大寫或底線檔名也能開、能存
pub struct PostSlug(String);   // 新網址：^[a-z0-9]+(-[a-z0-9]+)*$。建立和改名只收這個
impl PostSlug { pub fn parse(s: &str) -> Option<Self>; }

#[derive(Serialize, specta::Type)]
pub struct PostFile {
    name: String,        // 檔名去掉 .md，就是網址
    text: String,        // 整份檔案
    version: String,     // sha256 hex
    published: bool,     // origin/main 有這個檔（網址鎖）
}

#[derive(Serialize, specta::Type)]
#[serde(tag = "kind")]
pub enum PostError {
    Conflict { text: String, version: String },  // 檔案在 app 外被改過
    Exists,                                       // 建立或改名的目標已經有了
    Locked,                                       // 已發布，不能改網址
    Invalid,                                      // 網址或檔名不合規則
    NotFound,
    Failed { message: String },
}

pub fn list(paths: &RepoPaths) -> Result<Vec<PostFile>, PostError>;   // 一次 `git ls-tree --name-only origin/main -- site/src/content/posts/` 算 published；沒有 origin/main 時全部 false
pub fn create(paths: &RepoPaths, slug: &str, text: &str) -> Result<String /* version */, PostError>;
pub fn save(paths: &RepoPaths, name: &str, text: &str, base: &str) -> Result<String, PostError>;
pub fn rename(paths: &RepoPaths, from: &str, to: &str, base: &str) -> Result<(), PostError>;
pub fn delete(paths: &RepoPaths, name: &str) -> Result<(), PostError>;
```
- 寫檔：先寫 `posts/.tmp-<name>.part`（不是 `.md`，網站的 `**/*.md` 不會讀到半個檔）再 rename。`store::clean_leftovers` 多清 `posts/.tmp-*.part`；`.gitignore` 加 `site/src/content/posts/.tmp-*`。
- 所有寫入拿 `store` 的同一把鎖（`one_writer()`）：「移除照片時檢查文章」和「存一篇用到那張照片的文章」不會交錯。`one_writer` 改成 `pub(crate)`。
- `rename`：`to` 已存在 → `Exists`；`from` 已發布 → `Locked`（後端再擋一次，不只靠畫面）；`base` 不符 → `Conflict`。只改名、不改內容（前端先存再改名）。
- `delete`：不比對版本（確認視窗已經問過）。
- 指令（`commands.rs`）：`list_posts`、`create_post`、`save_post`、`rename_post`、`delete_post`，都是 `async`，repo 從 `ActiveRepo` 拿。`list_photos` 的 `Library` 不動。
- `site.json` 的時區：`progress.rs` 的 `site_url` 旁邊加 `site_time_zone(repo) -> String`（讀不到用 `Asia/Taipei`），指令 `site_info() -> SiteInfo { time_zone }`。預覽顯示日期用。

### 前端
```ts
// src/postFile.ts：整份文字 ⇄ 表單
export interface Fields {
  title: string; date: string; description: string; cover: string; photos: string[]; draft: boolean;
}
export interface Parsed {
  fields: Fields;
  extra: Pair[];        // 不認得的欄位，原樣保留（yaml 的 Pair 節點），寫回時放在後面
  rawFront: string;     // 原本的 frontmatter 文字
  body: string;         // 結尾 --- 之後的每一個位元組
}
export type ParseResult = { ok: true; post: Parsed } | { ok: false; error: string; body: string };
export function parsePost(text: string): ParseResult;              // 擷取規則照 Astro 的正規式
export function writePost(post: Parsed, fields: Fields | null): string;
// fields === null：只有內文改了，frontmatter 原樣（rawFront）寫回，不重排手寫的格式
// fields !== null：固定順序 title、date、description、cover、photos、draft，空的選填欄位不寫，extra 接在後面；YAML 註解不保留
export function newPost(now: Date): Parsed;                        // draft: true、date 是現在（帶電腦時區）

// src/postDate.ts
export function stampDate(local: Date): string;                    // "2026-12-10T14:30+08:00"，offset 取那個時刻的電腦時區（處理夏令時間）
export function toLocalInput(date: string): string | null;         // 給 <input type="datetime-local">；格式認不得回 null，表單顯示原字串、不改它
export function postDateLabel(date: string, timeZone: string): string; // "2026.12.10"，和網站 fmtPostDate 同一組測試案例

// src/postSlug.ts
export function isSlug(s: string): boolean;                        // ^[a-z0-9]+(-[a-z0-9]+)*$
export function defaultSlug(today: string /* "2026-12-10" */, taken: ReadonlySet<string>): string; // 2026-12-10、-2、-3…
export function slugProblem(s: string, taken: ReadonlySet<string>, published: boolean): "locked" | "invalid" | "taken" | null;

// src/postInsert.ts
export function insertPhoto(text: string, caret: number, id: string): { text: string; caret: number };
// 插在游標所在那一行的行尾之後，前後補到剛好一個空行（自成一段）；caret 移到插入那行之後

// src/postUse.ts
export function mentions(text: string, id: string): boolean;       // 和 Rust store::mentions 同一份測試案例
export function usedIn(posts: readonly PostFile[], id: string): PostFile[];
export function photosOf(post: Parsed): string[];                  // 內文 photo:<id>、photos:、cover:，「只看這篇用到的」用

// src/postCheck.ts：發布前檢查（發布視窗用）
export type Problem =
  | { kind: "unreadable"; post: string; error: string }            // frontmatter 解析不了（用 Astro 的選項）
  | { kind: "noTitle"; post: string }
  | { kind: "badDate"; post: string; date: string }                // new Date() 是 Invalid Date
  | { kind: "missingPhoto"; post: string; id: string };
export function problems(posts: readonly PostFile[], photoIds: ReadonlySet<string>): Problem[]; // 草稿也檢查
```
- `library.ts` 的 `Mode` 加 `"posts"`；`View` 加 `post: string | null`（目前這篇，和照片的 `current` 分開，切模式不會互相蓋掉）。
- 存檔：`src/hooks/usePostEditor.ts`，自動存 500 ms（`POST_SAVE_DELAY_MS`，和照片的 400 ms 分開），同一篇排隊不重疊。狀態：

| 從 | 事件 | 到 |
|---|---|---|
| clean | 打字 | dirty（排 500 ms） |
| dirty | 500 ms 到 | saving |
| saving | 成功 | clean（記下新 version）；這期間又打字 → dirty |
| saving | `Conflict` | conflict（停止自動存，app 裡的內容留在畫面上） |
| saving | 其他錯誤 | dirty（顯示錯誤，下次打字再試） |
| conflict | 「用檔案裡的版本」 | clean（換成檔案內容） |
| conflict | 「用 app 裡的版本」 | saving（base 換成檔案現在的 version 再存） |
| clean | app 回到前景 | 重新讀列表和這篇（dirty／saving／conflict 時不讀） |

  純 reducer 放 `src/postSave.ts`（vitest），hook 只接計時器和 IPC。回到前景用 `window` 的 `focus` 事件（Tauri 和 `e2e:browser` 都有）。切到別篇、切模式、關視窗前先 flush。
- 鍵盤：`useLibraryKeys` 在 `mode === "posts"` 時整個不作用（`paused`）。
- 預覽：`src/postPreview.ts` 把 Markdown 轉成 hast（unified＋同一組外掛），`photo:` 換成 `figure`，判斷「只有照片的段落」照搬 `rehype-photos.ts` 的規則；找不到的 id 換成紅字節點。`src/components/PostPreview.tsx` 用 `hast-util-to-jsx-runtime` 畫，照片圖用 `usePhotoImage`（960）。預覽的 CSS 從網站 `global.css` 抄 `.prose`、`.frame` 需要的幾條到 `src/styles/`（不 import 網站的 CSS 檔，app 是另一個 bundle）。
- 照片條：橫向虛擬捲動（固定格寬），`library.ts` 加 `visibleRange(count, itemSize, scroll, viewport, overscan)`，縮圖 640。

## 單位（一個單位一個 PR，照順序）

每個單位：worktree `contact-sheet/.claude/worktrees/<名稱>`、分支 `feat/<名稱>`；先寫會紅的測試 → 實作 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny` 全過、`pnpm e2e:browser` 全過、動到網站時 `cd site && npm run check` → 更新 PLAN.md「目前進度」→ PR。標「審查」的單位合併前開獨立審查 session（照 Home pstack「拷問改動」）。介面文字全部 `tr()`，`en.ts` 補英文。

### 1. `post-format`：frontmatter 讀寫、日期、網址規則（app＋網站同一個 PR）
- 前端：`src/postFile.ts`、`src/postDate.ts`、`src/postSlug.ts`；根目錄 `package.json` 加 `yaml`（版本和 `site/package-lock.json` 裡的一樣）。
- 網站：`site/src/lib/dates.ts`（`fmtPostDate`）；`site.json` 加 `"timeZone": "Asia/Taipei"`；`index.astro`、`posts/[...slug].astro` 改用 `fmtPostDate`（照片頁的 `fmtDate` 不動）；`site/docs/post-template.md` 和 `site/README.md`「文章寫法」改成新日期格式和 UUID、說明可以在 app 的「文章」裡寫。
- vitest：
  - `parsePost`／`writePost`：固定順序；空選填不寫；未知欄位（字串、清單、巢狀）原樣、在後面；內文一個位元組都不變（CRLF、結尾沒換行、內文裡也有 `---`、BOM、frontmatter 前有空行）；`fields === null` 時整份輸出和輸入一樣；YAML 註解被拿掉；標題 `"123"`、`yes`、`a: b`、含引號的寫回後用 Astro 的選項解析出來一樣（round-trip）；解析不了的 frontmatter 回 `ok: false`、不丟例外。
  - 用 property 測試（自己寫的小產生器，不加套件）：隨機內文＋隨機欄位，`parsePost(writePost(p, f)).post.body === p.body`。
  - `stampDate`：`TZ=Asia/Tokyo` 寫成 `+09:00`、`TZ=America/New_York` 夏令／冬令各一（vitest 設 `process.env.TZ` 跑子程序，或在 `vitest.config` 用 `poolOptions` 分組，實作時挑能動的）。`toLocalInput` 認不得的格式回 null。
  - `defaultSlug`、`slugProblem`：當天沒有、已有 `2026-12-10`、已有到 `-3`；大寫、空白、中文、開頭結尾 `-`、`--` 都 invalid；已發布回 locked。
  - `postDateLabel` 和網站 `fmtPostDate`：同一組案例放 `site/src/lib/dates.cases.json`，兩邊的測試都讀（`+08:00` 的 23:30、`+09:00` 的 00:30 → 台灣前一天 23:30、只有日期 `2026-12-05`）。
- 網站：`node:test` 測 `fmtPostDate`，另外用 `@astrojs/internal-helpers` 的 `parseFrontmatter`＋`new Date()` 走一次「檔案文字 → 顯示日期」。`npm run check` 照樣過。
- 不需要獨立審查（純函式，反目標「改動內文」由 property 測試守）。

#### 實作完和上面寫的不一樣的地方
- **`writePost(post, null)` 拆成兩個函式**：`writeRaw(raw)` 原樣寫回（只改內文時用），`writePost(post, fields)` 重寫 frontmatter。讀不了的文章回 `{ ok: false, error, raw }`，`raw` 是 `RawPost`（`head`、`rawFront`、`body`），不是只有 `body`：單位 3 只改內文時要把讀不了的 frontmatter 原樣寫回去。`Parsed` 多 `head`（開頭 `---` 前的 BOM 或空行，照樣保留）和 `dateNode`。
- **錯誤是型別不是字串**：`FrontError = yaml（帶 yaml 的訊息）| toml | notMap | field`，介面文字由單位 3 用 `tr()` 寫。`field` 照網站 `content.config.ts` 的型別判斷（`title: 123`、`cover:` 空值、`draft: yes`、`photos: a` 都算讀不了），不會出現「app 讀得懂、網站建不起來」。沒寫的欄位是預設值（`title` 空字串、`date` 空字串），交給單位 5 的發布前檢查。
- **日期沒改就用原本的節點**：`yaml` 會幫像 timestamp 的新字串加引號（`"2026-12-05"`），所以 `fields.date` 和原本的寫法一樣時沿用原節點，手寫的 `date: 2026-12-05` 改標題後不會變成有引號。`title`、`draft` 一定寫；`date` 空的時候不寫。
- **其他寫法細節**：`lineWidth: 0`（長標題不折行）；CRLF 的檔案 frontmatter 也用 CRLF；沒有 frontmatter 的檔案讀得到（整份是內文），改表單時在最前面加 frontmatter，原本的字接在後面（只有這種情況重讀後內文多一個開頭換行）。`newPost` 的內文是 `"\n"`，文字框怎麼對應內文由單位 3 決定。
- **時區測試**：直接在測試裡改 `process.env.TZ`（vitest 預設 `forks`，Node 改 `TZ` 會重設時區快取），不用子程序或分組。台灣、東京、紐約冬令／夏令、UTC、印度 `+05:30`。
- **`toLocalInput`**：換成電腦時區的同一個時刻（`+09:00` 的 00:30 在台灣電腦顯示 23:30），只有日期的照網站當 UTC 午夜。`postDateLabel` 讀不懂的日期照原字顯示。`slugProblem` 先判斷 `locked`；`taken` 由呼叫端拿掉這篇自己的網址。
- **網站測試**：`site/src/lib/dates.test.ts` 用 `@astrojs/internal-helpers/frontmatter` 的 `parseFrontmatter`（astro 帶進來的，沒有寫進 `site/package.json`）。另外手動放一篇 `date: 2026-12-11T00:30+09:00` 的文章跑 `astro build`，首頁和文章頁都顯示 `2026.12.10`，跑完刪掉。
- **測試數字**：vitest 新增 104 個（`postFile` 47 含 1,000 次 property、`postDate` 25、`postSlug` 32），網站 `node:test` 新增 7 個。改壞檢查：`writePost` 把內文的 CRLF 換成 LF，CRLF 測試和 property 測試都變紅。

### 2. `posts-store`：文章檔案的後端（審查）
- `src-tauri/src/posts.rs`、`posts_tests.rs`；`Cargo.toml` 加 `sha2`；`store.rs` 的 `one_writer` 改 `pub(crate)`、`clean_leftovers` 清 `.tmp-*.part`；`progress.rs` 加 `site_time_zone`；5 個文章指令＋`site_info`；`pnpm bindings`；`.gitignore`。
- `mentions` 共用案例：`src-tauri/tests/fixtures/mentions.json`，`store::mentions` 改 `pub(crate)`，`store_tests.rs` 讀它跑（現在的 id 邊界測試搬進這份檔案）。
- Rust 測試：
  - 外部修改：讀 → 外面改檔 → `save` 回 `Conflict`，帶的是外面的內容；`base` 對的時候寫進去、回新的 version；兩次 `save` 用舊 `base` 第二次回 `Conflict`。
  - 原子寫入：寫入中途失敗（用 `commit_photo_with` 一樣的注入方式，或唯讀資料夾）原檔不變、沒留下 `.md` 的暫存檔；`clean_leftovers` 清 `.part`、不碰 `.md`。
  - `create`：已存在回 `Exists`、內容不變；`PostSlug` 擋 `../x`、`a/b`、`A`、`.x`、空字串。
  - `rename`：目標已存在、已發布（暫存 repo＋bare origin，`origin/main` 有檔）回 `Locked`；成功後舊檔不在、內容一樣。
  - `delete`：刪掉、其他文章不動；不存在回 `NotFound`。
  - `list`：只有第一層 `.md`（子資料夾、`.txt`、`.tmp-*.part` 不列）；沒有 origin 或沒有 `origin/main` 時 `published` 全部 false；資料夾不存在回空的。
  - 同時存一篇用到照片 X 的文章和移除照片 X：不會兩個都成功（拿同一把鎖，用兩條執行緒跑多次）。
- bridge 測試：`create_post` → `list_posts` → `save_post` → `delete_post` 走一次。

#### 實作完和上面寫的不一樣的地方
- **`list` 回 `Posts { posts, unreadable }`，不是 `Vec<PostFile>`**：不是 UTF-8 的 `.md`（例如 Big5）如果用 lossy 轉成字串給前端，版本是原檔的雜湊，存檔會比對成功、把亂碼寫回去。改成不列進 `posts`、檔名放 `unreadable`（和照片的 `Album.unreadable` 一樣），單位 3 要顯示出來。
- **`list` 只列一般檔**：名字是 `.md` 的資料夾、符號連結、`.` 開頭的檔（含 `.tmp-*.part`）都不列。`PostName` 擋空字串、`.` 開頭、`/`、`\`、`\0`。
- **`save` 時檔案在 app 外被刪掉回 `NotFound`**，不重新建檔（不然外面刪掉的文章會被自動存寫回來）。單位 3 決定畫面怎麼說。
- **`create` 是「鎖內先看有沒有、再暫存檔＋rename」**，不是 `OpenOptions::create_new`：`create_new` 會先建一個空的 `.md` 再寫，網站或 git 可能讀到空檔。app 自己的寫入都在同一把鎖裡；外面的程式剛好在這一瞬間建同名檔會被蓋掉，和 `save` 的「比對完、rename 前」一樣可以接受。
- **`rename` 檢查順序**：網址不合規則 `Invalid` → 原檔不在 `NotFound` → 已發布 `Locked` → 目標已有 `Exists` → 版本不符 `Conflict`。`from == to` 時只比對版本、不動檔案。
- **錯誤訊息**：io 錯誤的 `NotFound` 對應 `PostError::NotFound`，其他是 `Failed { message }`（`trf!` 中英文）。`list_posts` 等五個指令的錯誤型別是 `PostError`；還沒選 repo 時是 `Failed`。`site_info` 回 `{ time_zone }`（和 `Library.total_bytes` 一樣 snake_case）。
- **「同時存文章和移除照片」測試**：計畫寫「不會兩個都成功」，但先移除照片、再存一篇用到它的文章本來就是兩個都成功（之後由單位 5 的發布前檢查擋）。改成確定性的測試：存檔拿著鎖時（`save_with` 的注入點）另一條執行緒移除照片，移除要等存檔寫完，看到新內容而回 `Blocked`。另外兩條執行緒用同一個舊版本存同一篇，只有一個成功。
- **`mentions` 共用案例**：`src-tauri/tests/fixtures/mentions.json`（13 筆 `{ text, id, expected }`），`store_tests::mentions_follows_the_shared_cases` 讀它；原本兩個 id 邊界測試搬進去，只留一個「較長的 id 不擋移除」的整合測試。
- **測試數字**：cargo lib 150 → 179（`posts_tests` 28、`progress` 的 `site_time_zone` 1、`store` 淨增 0），bridge 15 → 16（`create_post` → `list_posts` → `save_post`（含 `Conflict`）→ `rename_post` → `delete_post`、`site_info`）。改壞檢查：拿掉 `save` 的版本比對，4 個測試變紅。
- **本機編譯**：worktree 用 `CARGO_TARGET_DIR=<main 的 src-tauri/target>` 共用快取，不用冷編譯 7–10 分鐘（只重編自己的 crate 和 `sha2`）。
- **獨立審查 6 條發現全修**（`.decisions/audit-posts-store.md`；每條先寫會紅的測試，修完再用審查的 bridge 腳本重跑一次）：
  1. NFD 檔名（`café.md`）的已發布文章判成沒發布、能改網址：macOS 的 git 存 NFC，`read_dir` 是 NFD。`published` 比對兩邊都先轉 NFC（`icu_normalizer`，依賴樹裡本來就有，關掉預設 feature 不多拉 crate）。
  2. 外面存成非 UTF-8 時 `Conflict` 帶 lossy 文字、存回去變亂碼：新增 `PostError::Unreadable`，`save`／`rename` 比對到這種檔回它、不回 `Conflict`（和 `list` 的 `unreadable` 一致）。單位 3 要顯示「這篇不是 UTF-8，請在別的編輯器另存」並停止自動存。
  3. 一篇讀不了（沒權限）讓整個 `list` 失敗：讀不了的放進 `unreadable`，讀之前被刪的跳過。
  4. macOS 上 `Tokyo → tokyo` 回 `Exists`：目標「存在」時，只差大小寫、而且資料夾裡沒有一個名字剛好是 `tokyo.md` 的檔，就當成是自己、照常改名；大小寫有分的磁碟上兩個檔都在仍回 `Exists`（這個測試只在 Linux CI 真的跑得到）。
  5. 網址沒有長度上限、246–250 字元時暫存檔名太長：`PostSlug` 最長 200 bytes（`MAX_SLUG_LEN`），前端 `postSlug.ts` 的 `isSlug` 同步 `MAX_SLUG_LENGTH = 200`。
  6. （main 就有）非 UTF-8 文章讓所有照片都移除不了：`store::posts_using` 改讀位元組、lossy 後找 id（id 是 ASCII，lossy 不影響比對）。
  - 審查沒能實測的 Windows 項目：`PostName` 也擋 `:`（磁碟前綴、替代資料流）和 `CON`／`PRN`／`AUX`／`NUL`／`COM1–9`／`LPT1–9`（不分大小寫、後面接 `.` 或空白也算）。只有純解析測試，Windows 上真的寫檔沒測。
  - 測試數字：`posts_tests` 28 → 36（加 8 個，其中一個只在大小寫有分的磁碟上真的比對），cargo lib 179 → 187。

### 3. `posts-editor`：「文章」模式、列表、表單、文字框、自動存（審查；觀感，截圖給 user）
- 工具列加「文章」；`Mode`、`View.post`；`useLibraryKeys` 在文章模式暫停。
- `src/components/Posts.tsx`（左列表：新到舊、草稿標「草稿」、最上面「新文章」）、`PostForm.tsx`（標題、日期時間、摘要、封面〔只能清掉〕、文末印樣〔排順序、移除〕、草稿、網址〔已發布時唯讀並寫原因〕）、文字框。這個單位先不放預覽和照片條（版面留位置）。
- `src/postSave.ts` reducer＋`usePostEditor`：自動存、衝突提示「這篇在 app 外被改過」＋兩個選項、回到前景重讀、新文章打第一個字才 `create_post`、改網址＝先存再 `rename_post`。
- 刪除：「刪除文章…」→ 確認視窗（規格的那句話）→ `delete_post` → 停在列表下一篇。
- frontmatter 解析不了的文章：表單換成錯誤訊息＋原始 frontmatter，內文照樣可以改（只動內文時 frontmatter 原樣寫回）。
- vitest：`postSave.test.ts` 照上面的表格每條一個案例，加「saving 中又打字，存完要再存一次」「conflict 時打字不會觸發存檔」。
- e2e（`e2e/flows/`）：`post-new`（按新文章不打字 → 沒有檔；打字 → 0.5 秒後檔案內容是預期的 frontmatter＋內文、`draft: true`、網址是今天）、`post-conflict`（外面改檔 → app 打字 → 出現提示 → 選「用 app 裡的版本」→ 檔案是 app 的內容；再來一次選檔案的版本）、`post-delete`、`post-slug`（改網址後舊檔不在；`origin/main` 有的文章網址欄是唯讀）。截圖給 user 看「文章」模式。

### 4. `posts-preview`：預覽和照片條
- 根目錄 `package.json` 加 `unified`、`remark-parse`、`remark-gfm`、`remark-smartypants`、`remark-rehype`、`hast-util-to-jsx-runtime`（版本對齊 `site/package-lock.json`）。
- `src/postPreview.ts`＋`PostPreview.tsx`：日期（`postDateLabel`＋`site_info` 的時區）、標題、摘要；`photo:` 照片 960、全寬、直幅縮窄、alt 當說明；文末印樣排成格子、內文已有的略過；找不到的照片紅字「找不到照片 `<id>`」。打字時預覽 debounce 150 ms，不卡輸入。
- 照片條 `PostStrip.tsx`：全部照片新到舊、橫向虛擬捲動、切換「只看這篇用到的」（`photosOf`）；點照片 `insertPhoto`；每張「加到文末印樣」「設為封面」（改表單欄位，走同一個自動存）。
- vitest：`postPreview`（只有照片的段落變 figure、段落裡夾字的照片也變 figure、找不到的 id 變紅字節點、印樣略過內文已有的、alt 當說明）；`insertPhoto`（空文件、游標在行中間 → 插在行尾後、前後已經有空行不重複補、在文件結尾、CRLF 文件用 `\r\n`）；`photosOf`；`visibleRange`。
- e2e：`post-photo`（打字 → 點照片 → 文字框多一段 `![](photo:<id>)` → 預覽有圖 → 檔案內容正確；「設為封面」後 frontmatter 有 `cover:`；「只看這篇用到的」只剩那張）。1,000 張的照片條：沿用 `many` 的假資料量切到文章模式的時間，記在 PR。

### 5. `posts-links`：「用在」、發布前檢查、草稿提醒（審查）
- `src/postUse.ts`（`mentions` 讀共用案例）、`src/postCheck.ts`。
- 編輯欄（格狀、單張）加「用在：〈標題〉…」，點了切到文章模式那篇。文章列表和相簿都在 `App` 裡，`list_posts` 在開啟、發布後、回到前景時讀。
- 發布視窗：`problems()` 不是空的就列出（哪篇、什麼問題）、發布鍵停用；待發布裡有草稿就列出那幾篇和「草稿在 GitHub 上看得到，網站上看不到」。開視窗時重讀文章（不用 app 裡的舊資料）。
- `commitMessage` 的 `posts` 分成新增／更新／刪除（「新增 1 篇文章」比「更新 1 篇文章」準），vitest 跟著改。
- vitest：`postCheck`（空標題、只有空白的標題、沒有 title 欄位、日期 `2026-13-01`、內文／`photos:`／`cover:` 各引用一張不存在的照片、草稿也擋、解析不了）；`usedIn`（共用案例）；`commitMessage`。
- e2e：`post-publish`（寫一篇引用不存在照片的文章 → 發布視窗列出問題、不能按 → 修好 → 列出草稿提醒 → 發布到本機 bare repo）、`post-used`（單張的「用在」點了跳到那篇）。
- 審查重點：反目標「發布會讓網站建置失敗的文章」——拿 `problems()` 判定沒問題的各種寫法真的去 `cd site && npm run build`（暫存 repo 複製一份 `site/`），確認不會有「app 說可以、網站建不起來」。

## 和規格不一樣、agent 決定的地方（user 沒逐項確認）
- **插入照片的位置**：規格寫「在游標位置插入、自成一段」。游標在一行中間時，照字面會把一句話切成兩段；改成插在游標那一行的行尾之後。游標在行首或空行時就是游標位置。
- **網站的測試文章**：規格寫「`npm run check` 加一篇帶 `+08:00` 和 `+09:00` 的測試文章」。放進 `site/src/content/posts/` 的文章會真的上線（草稿在正式建置不會顯示，就測不到日期）。改成單位 1 用 `node:test` 走「檔案文字 → Astro 的 `parseFrontmatter` → `Date` → `fmtPostDate`」，案例和 app 共用；單位 5 審查時在暫存複本跑一次真的 `astro build`。
- **只動內文時不重寫 frontmatter**：規格寫「frontmatter 固定順序、YAML 註解不保留」。只改內文時 frontmatter 原樣寫回，手寫的格式和註解要等到改了表單欄位才會被整理。
- **原始 HTML 預覽不畫**：見做法比較。
- **`commitMessage` 分新增／更新／刪除文章**：規格沒寫，順手讓發布視窗的訊息準一點（單位 5）。
- **後端也擋已發布文章改網址**：規格只說畫面鎖住；`rename_post` 也回 `Locked`。

## 實作完和上面寫的不一樣的地方
（每個單位做完在這裡補，格式照 `docs/plans/2026-12-09-app-v1.md`。）
