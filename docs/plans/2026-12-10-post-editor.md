# 文章編輯器 Implementation Plan

**Goal:** 在 app 裡寫一篇文章：填表單、打 Markdown（工具列加格式、顏色）、點照片插入、選字型，用現有的發布鍵發布。（2026-12-10 看過單元 3 截圖後拿掉預覽，見「看過單元 3 截圖後改的範圍」。）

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
（2026-12-10 user 決定不做預覽，這段作廢，留著當紀錄。）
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

#### 實作完和上面寫的不一樣的地方
- **多一個純函式檔 `src/postEdit.ts`**：`bodyOf`／`withBody`（文字框不顯示結尾 `---` 後面的那個換行，寫回時補回去；只改內文走 `writeRaw`，frontmatter 一個字都不動，讀不了的 frontmatter 也一樣）、`withFields`（frontmatter 讀不了時回 `null`，表單不能改）、`entryOf`／`newestPosts`（列表：日期新到舊，沒有日期或讀不懂的放最後）、`postError`（把 IPC 丟出來的東西變成 `PostError`）。
- **reducer 多兩個狀態**：`unreadable`（存檔回 `Unreadable`）、`gone`（存檔回 `NotFound`，檔案在外面被刪掉）。兩個都停止自動存、打字不存。`gone` 有「用 app 裡的內容重新建立」（用原本的網址 `create_post`）。回到前景重讀時檔案又讀得到（改成 UTF-8 了、被放回來了）→ 進 `conflict` 讓 user 選版本，不直接蓋掉 app 的內容。`conflict`／`unreadable`／`gone` 在 `clean` 也進得去（改網址時 `rename_post` 發現檔案被改過）。
- **其他錯誤 → dirty＋`held`**：`held` 時計時器不排，下次打字清掉 `held` 才再存（表格的「下次打字再試」）；錯誤訊息留到存成功才清。
- **新文章的網址被外面先建了（`create_post` 回 `Exists`）**：換成 `<網址>-2` 再存（修審查後：一直被佔就往下找，見下面審查第 4 條）。
- **hook 自己存一份最新狀態（ref）**，不從 React state 讀：計時器、flush、改網址、刪除都排在同一條 promise 佇列，讀到的一定是上一個動作做完的狀態，不會用舊的 version 存兩次。
- **「文章」模式的元件一直掛著（`hidden`）**：切到格狀／單張時編輯器的狀態和排著的存檔都還在，不用在切模式時 flush；切到別篇／新文章前 `await flush()`，存完不是 `clean`（衝突、讀不了、被刪）就不切，提示留在畫面上。關視窗用 `pagehide` 觸發 flush（不等結果，Tauri 真的關視窗時有沒有寫進去沒有實測）。
- **改網址是「改網址」按鈕或 Enter**，不是每打一個字就改名。還沒建檔的新文章只換要建的檔名。已發布的網址欄唯讀，寫「已發布，網址不能改（改了舊網址會失效）」。
- **列表**：讀不了的文章（`unreadable`）列在列表下面，寫「不是 UTF-8 或沒有權限，請在別的編輯器另存成 UTF-8」；frontmatter 讀不了的標「frontmatter 有錯」，點開後表單換成錯誤訊息＋原始 frontmatter，內文照樣能改。日期照 `site_info` 的時區顯示（和網站一樣）。
- **待發布數**：~~存檔的路徑不在 `pending` 裡時才重讀相簿~~ 修審查後改成每次只跑 `pending_changes`（見下面審查第 3 條）。
- **版面**：上面是表單（格狀：標題；日期｜網址｜草稿；摘要；封面｜文末印樣），下面是整寬的文字框，底下一列是存檔狀態和「刪除文章…」。預覽和照片條留給單位 4。
- **lint**：元件裡不能寫 effect（`niwa/effects-in-hooks-dir`），列表和選擇的邏輯放 `src/hooks/usePosts.ts`，網址欄用 `key={slug}` 重設，不用 effect。
- **e2e**：`post-conflict` 另外驗「已存的狀態回到前景（`focus` 事件）會重讀檔案」。
- **測試數字**：vitest 276 → 304（`postSave` 19、`postEdit` 9），e2e:browser 12 → 16 個流程。
- **user 看過截圖**：版面沒意見，但覺得「用 Markdown 寫太工程化」，要工具列和字型，範圍改成下面的單元 4–6。
- **獨立審查 4 條發現全修**（`.decisions/audit-posts-editor.md`；每條先寫會紅的測試，e2e `post-outside` 在舊程式上逐條實測變紅）：
  1. 在格狀／單張時外面改了文章，回來點開是舊內容：`focus` 不管在哪個模式、目前這篇什麼狀態都重讀列表；目前這篇只在重讀前後狀態沒變（同一個物件）時才照 `loaded` 規則更新，存檔中途回來的舊列表不會蓋掉剛存好的內容。點開別篇時先用列表裡的內容立刻打開，再重讀一次，user 還沒打字就換成檔案現在的內容（先等重讀再開會讓 user 打的字落在上一篇的欄位，`post-slug` 就是這樣紅的）。
  2. CRLF 文章改一個字整段變 LF：`withBody` 在原本內文的換行全是 CRLF 時（內文沒有換行就看 frontmatter）把文字框給的 LF 轉回 CRLF；LF 和 CRLF 混著的檔不轉（文字框已經分不出來原本哪一行是哪種）。
  3. 改回原樣待發布數停在 1：新增指令 `pending_changes`（只跑 `git status`），文章每次存檔、建立、改名、刪除後只更新 `pending`，不重讀整個相簿。
  4. 網址和 `-2` 都被外面先建時變 `-2-2`：hook 記住這篇新文章第一次試的網址和試過被拒的網址，從第一次的網址往下找（`-3`）；改網址或換篇時清掉。
- **非 UTF-8 的文章直接轉（user 2026-12-10：「不是 UTF-8，就轉啊」）**：後端 `posts::decode` 先試 UTF-8，再看 BOM（UTF-16），都不是就用 `chardetng` 猜（頂級網域提示 `tw`，偏向 Big5），用 `encoding_rs` 解，解碼有錯才算讀不了。`PostFile.encoding` 帶原本的編碼名稱（UTF-8 是 `null`），畫面寫「這篇原本是 Big5，存檔時會轉成 UTF-8」；只打開不寫檔，改了字自動存時寫成 UTF-8。版本還是原檔位元組的雜湊，外面改成別的編碼時 `Conflict` 帶解好的文字。`unreadable` 現在只剩解碼失敗（實際上幾乎只有沒權限）。照片移除檢查「被哪篇用到」也用同一個解碼（UTF-16 的文章原本找不到 id）。
- **測試數字（修審查後）**：vitest 304 → 312（`postEdit` +5、`postSave` +3），cargo lib 187 → 189（`posts_tests` 改 2、加 2；另 1 個 `--release`），bridge 16（指令清單加 `pending_changes`、文章流程驗它列出新文章），e2e:browser 16 → 17 個流程（`post-outside`）。
- **`.gitattributes` 把 `e2e/fixtures/posts/` 標成 binary**：Windows CI 的 `core.autocrlf=true` 會把 Big5 範例檔轉成 CRLF，app 照原檔換行寫回 CRLF，`post-outside` 比對 LF 失敗（第一次 PR CI 的 `e2e-app` 就是這樣紅的）。

### 2026-12-10 看過單元 3 截圖後改的範圍（user 決定）
user 看過「文章」模式截圖：「用 Markdown 寫太工程化」，要工具列按鈕（粗體、顏色等）和 Google 字型。決定（不要再問）：保留 Markdown 文字框，上面加工具列，按鈕一看就知道是什麼格式；**不做預覽**；顏色只有四種固定色（橘紅、琥珀黃、綠、淡灰）；每篇文章選一種字型（預設、思源宋體、霞鶩文楷、芫荽），要涵蓋中英日，字型檔下載下來跟網站一起部署；不插入照片以外的檔案（圖片從照片庫挑）。規格已跟著改（「工具列」「顏色」「字型」）。

所以原本的單元 4 `posts-preview` 拆掉：預覽不做，照片條變成新的單元 5，原本的單元 5 變成單元 6。預覽用的 `unified`／remark 套件不加。

#### 做法比較：顏色存成什麼
| | A. HTML `<span class="ink-accent">字</span>`（**選這個**） | B. `remark-directive` 的 `:ink[字]{.accent}` | C. 任意 `style="color:…"` |
|---|---|---|---|
| 網站要改什麼 | 只加四個 CSS class（Astro 本來就照畫 Markdown 裡的 HTML） | 加 remark 外掛＋轉成 span | 不用改，但顏色不受控 |
| 文字框裡看起來 | 看得到標籤，但按鈕幫你加、再按一次拿掉 | 比較短，但不是標準 Markdown，別的編輯器不認得 | 最長 |
| 只有四種顏色 | class 名稱固定，發布前檢查可以擋不認得的 | 一樣 | 擋不住 |

選 A。class：`ink-accent`、`ink-amber`、`ink-green`、`ink-dim`。

#### 做法比較：字型怎麼放
- 用 `@fontsource/noto-serif-tc`、`@fontsource/lxgw-wenkai-tc`、`@fontsource/iansui`（Google Fonts 同一份字型、已經照 unicode-range 切片；版本實作時查）。只放 400、700 兩個字重。實作第一步：確認三款都有日文假名和拉丁字母，沒有的話用 `font-family` 後備（例如假名退回 Noto Serif JP 的同類字型），結果寫回這裡。
- 只在 `font:` 是那款的文章頁載入那款的 CSS（Astro 會把 import 的 CSS 合進整個頁面類型，實作時實測：可能要在建置時把字型檔複製到 `public/fonts/<字型>/`，文章頁用 `<link>` 載入）。
- 檔案數：每款每個字重約一百多個切片。Cloudflare Pages 一次部署上限 20,000 檔，照片一張約 6 檔；實作後把字型檔數寫進 PLAN.md 待辦的「3,000 張照片搬 R2」那條，門檻跟著調。

### 4. `posts-toolbar`：工具列、顏色、字型（app＋網站同一個 PR；觀感，截圖給 user）
- `src/postToolbar.ts`（純函式，vitest）：`wrap(text, selection, marker)`（粗體 `**`、斜體 `*`、刪除線 `~~`、行內程式碼 `` ` ``；選取已經包著就拿掉；沒選取插入預設字並選起來）、`toggleLines(text, selection, prefix)`（`## `、`### `、`- `、`1. `、`> `；作用在選取範圍碰到的每一行；標題互換時換掉舊的 `#`）、`insertRule`（分隔線自成一段）、`link(text, selection, url)`、`ink(text, selection, color)`（包 `<span class="ink-…">`，同色再按一次拿掉，換色就換 class）。CRLF 文件照樣用 `\r\n`。回傳新文字和新選取範圍，文字框用它設游標。
- `src/components/PostToolbar.tsx`：按鈕用圖示或字（**B**、*I*、~~S~~、H2、H3、清單、編號、引言、`<>`、分隔線、連結、四個色塊），`title` 寫名稱和快速鍵（⌘B、⌘I、⌘K）。改文字走同一個 `api.edit`，自動存照常。
- 字型：`Fields` 加 `font`（`postFile.ts` 固定順序放在 `draft` 前；沒寫或預設不寫），表單加下拉選單，選項用那款字型顯示自己的名字（app 也要載入這三款字型的少量切片，或只用文字說明，實作時看 bundle 大小決定）。網站 `content.config.ts` 加 `font: z.enum(["serif", "kai", "iansui"]).optional()`，文章頁套 class 並載入字型；`global.css` 加 `--ink-amber`、`--ink-green` 和 `.ink-*`。
- vitest：每個按鈕的有選取／沒選取／再按一次拿掉／多行／CRLF；`font` 的讀寫（不認得的值算 `field` 錯誤，和網站的 enum 一致）。
- 網站：`npm run check` 過；放一篇用三款字型和四種顏色的暫存文章跑 `astro build`，看輸出 HTML 有 class、只載入那款字型的 CSS，跑完刪掉。
- e2e `post-toolbar`：打字 → 選取 → 按粗體、橘紅 → 檔案內容對；選字型 → frontmatter 有 `font:`。截圖給 user 看工具列。

#### 實作完和上面寫的不一樣的地方
- **字型涵蓋實測**：`@fontsource/noto-serif-tc`、`lxgw-wenkai-tc`、`iansui` 5.3.2（OFL-1.1）的 unicode-range 都含拉丁字母和假名（あ、ア、ー、の），不用後備字型。**芫荽只有 400**，粗體由瀏覽器合成；霞鶩文楷的 700 和 400 差得不多（看截圖）。
- **字型怎麼載入**：不用複製到 `public/`。`site/src/lib/postFonts.ts` 用 `import … from '@fontsource/…/400.css?url'`，Vite 會處理 CSS 裡的字型檔、輸出到 `_astro/`，文章頁用 `<link slot="head">` 只載入那一款（`Base.astro` 加 `head` slot）。`astro.config.ts` 加 Vite 外掛 `woff2-only` 拿掉 CSS 裡的 woff 後備，不然檔案數翻倍（1,083 → 537）。實測：三款 400＋700（芫荽只有 400）輸出 537 個 woff2、約 20 MB；打開一篇只下載 12–14 個切片，預設字型的文章一個都不載入。
- **app 的字型選單只用文字**（「預設（黑體）」「思源宋體」「霞鶩文楷」「芫荽」），不在 app 裡載入字型，bundle 不變大。
- **CRLF**：工具列的純函式只處理 LF（文字框的 `value` 一律是 LF），寫回走 `withBody` 照原檔換行轉回 CRLF；`postToolbar.test.ts` 最後一條驗整條路。
- **改文字框用 `document.execCommand("insertText")`**（只換掉有變的那一段），⌘Z 可以復原工具列做的修改；回傳失敗時退回直接設值。
- **連結**：按連結或 ⌘K 在工具列下面出現網址輸入列，Enter 加上、Esc 取消。網址有空白或括號時用 `<…>` 包。e2e 抓到在網址框按 Enter 時那個 Enter 會漏進文字框多一個換行，已修（`preventDefault`）。
- **多行選取**：行內格式和顏色每一行各自包（Markdown 的 `**` 和 `<span>` 不能跨段落），全部都包了才拿掉；選取前後的空白留在記號外面（`**字 **` 網站不會變粗）。斜體和粗體疊在一起時用星號數量的奇偶判斷（`***字***` 按斜體變 `**字**`）。整行格式的空行不加記號；編號從 1 往下數，清單和編號互換。分隔線插在游標那一行之後、前後各空一行，鄰近多的空行收成一行。
- **快速鍵**：⌘B、⌘I、⌘K（Windows 是 Ctrl），寫在按鈕的 `title`。
- **「插入圖片」按鈕留給單元 5**（它要捲到照片條）。
- **測試數字**：vitest 312 → 361（`postToolbar` 40、`postFile` 的 `font` +9），e2e:browser 17 → 18 個流程（`post-toolbar`：粗體、Ctrl+B 拿掉再加、橘紅換綠、undo、連結、清單、分隔線、字型）。

### 5. `posts-strip`：照片條（原單元 4 去掉預覽）
- 照片條 `PostStrip.tsx`：全部照片新到舊、橫向虛擬捲動、切換「只看這篇用到的」（`photosOf`）；點照片 `insertPhoto`；每張「加到文末印樣」「設為封面」（改表單欄位，走同一個自動存）。工具列的「插入圖片」按鈕捲到照片條、提示點一張。
- vitest：`insertPhoto`（空文件、游標在行中間 → 插在行尾後、前後已經有空行不重複補、在文件結尾、CRLF 文件用 `\r\n`）；`photosOf`；`visibleRange`。
- e2e：`post-photo`（打字 → 點照片 → 文字框多一段 `![](photo:<id>)` → 檔案內容正確；「設為封面」後 frontmatter 有 `cover:`；「只看這篇用到的」只剩那張）。1,000 張的照片條：沿用 `many` 的假資料量切到文章模式的時間，記在 PR。

#### 實作完和上面寫的不一樣的地方
- **插入位置**：照計畫「和規格不一樣」那條——游標在行中間插在那一行之後；游標在行首（含空行）就插在那裡。前後的空行（含只有空白的行）收成剛好一行，插入後游標停在下一段開頭，連點幾張會照順序排。結尾也補一個空行（`…\n\n`），接著打字就是新的一段。
- **CRLF**：`insertPhoto` 只做 LF（文字框的 `value` 一律是 LF），寫回走 `withBody` 轉回 CRLF，`postInsert.test.ts` 最後一條驗整條路。
- **⌘Z**：插入照片走 `usePostToolbar` 的 `replaceIn`（`execCommand("insertText")`），可以復原；照片條的按鈕 `onMouseDown` 擋掉，文字框不失焦、游標不跑掉。
- **`photosOf(text)` 收整份文字**（計畫寫 `Parsed`），frontmatter 壞了還是看內文；另外拆出 `inlinePhotos(body)`，標「內文」記號用（只給內文時開頭的 `---` 分隔線不會被當成 frontmatter）。內文只認 `](photo:<id>)`（後面可以接標題），和網站 `inlineIds` 一樣。
- **照片條的樣子**：固定格寬 150 px、縮圖 640、橫向虛擬捲動（`visibleRange`），滑鼠滾輪直的也能橫捲。每張下面兩個鈕「＋ 印樣」「封面」，已經是就變綠色的「✓ 印樣」「✓ 封面」、不能按；內文用到的照片框橘紅、左上角「內文」。frontmatter 壞了（表單關著）時這兩個鈕停用，點照片插入照樣可以。
- **「插入圖片」按鈕**：不另開挑照片的視窗，照片條本來就在畫面上。按了照片條上緣變琥珀色、提示「點一張照片，插入到游標那一行之後（Esc 取消）」，暫時忽略「只看這篇用到的」顯示全部；點一張或在文字框按 Esc 就結束。
- **表單的封面／文末印樣改縮圖**（2026-12-11，`feat/form-thumbs`，user 原本說要再改）：兩欄從 id 文字改成 108×72 小格縮圖（和照片條同一份 640 圖），`PostForm` 多收 `library`（id → `Photo`，`PostEditor` 從照片清單建）。照片庫沒有的 id 是紅色虛線框寫「找不到」＋id 前 8 碼，滑鼠移上去看完整 id。文末印樣橫排會換行，順序鈕從 ↑↓ 改成 ← →，每格有序號；封面和印樣的 × 照舊。e2e `post-photo` 加：表單出現縮圖、← → 換順序、外面改成不存在的 id 後顯示「找不到」、× 拿掉印樣和清掉封面。
- **測試數字**：vitest 371 → 401（`postInsert` 18、`postUse` 7、`visibleRange` 5），e2e:browser 19 → 20 個流程（`post-photo`）。1,000 張：從格狀切到文章模式、按新文章到照片條第一張縮圖出現 197 ms，只畫 12 格。

### 6. `posts-links`：「用在」、發布前檢查、草稿提醒（審查）
- `src/postUse.ts`（`mentions` 讀共用案例）、`src/postCheck.ts`。
- 編輯欄（格狀、單張）加「用在：〈標題〉…」，點了切到文章模式那篇。文章列表和相簿都在 `App` 裡，`list_posts` 在開啟、發布後、回到前景時讀。
- 發布視窗：`problems()` 不是空的就列出（另外擋不認得的 `ink-` class 和 `font:` 值）（哪篇、什麼問題）、發布鍵停用；待發布裡有草稿就列出那幾篇和「草稿在 GitHub 上看得到，網站上看不到」。開視窗時重讀文章（不用 app 裡的舊資料）。
- `commitMessage` 的 `posts` 分成新增／更新／刪除（「新增 1 篇文章」比「更新 1 篇文章」準），vitest 跟著改。
- vitest：`postCheck`（空標題、只有空白的標題、沒有 title 欄位、日期 `2026-13-01`、內文／`photos:`／`cover:` 各引用一張不存在的照片、草稿也擋、解析不了）；`usedIn`（共用案例）；`commitMessage`。
- e2e：`post-publish`（寫一篇引用不存在照片的文章 → 發布視窗列出問題、不能按 → 修好 → 列出草稿提醒 → 發布到本機 bare repo）、`post-used`（單張的「用在」點了跳到那篇）。
- 審查重點：反目標「發布會讓網站建置失敗的文章」——拿 `problems()` 判定沒問題的各種寫法真的去 `cd site && npm run build`（暫存 repo 複製一份 `site/`），確認不會有「app 說可以、網站建不起來」。

#### 實作完和上面寫的不一樣的地方
- **檢查照網站的方式讀 frontmatter**：`postFile.ts` 加 `frontData(text)`，和 Astro 一樣 `parseDocument(…).toJS()`（merge key、alias 都照網站展開），再照 `content.config.ts` 的 schema 一欄一欄比。不用 `parsePost` 的 `Fields`（它比網站嚴，例如 alias 就讀不了）。`problems(posts, unreadable, photoIds)` 多收 `list_posts` 的 `unreadable`（app 讀不了的檔也列出來）。
- **`Problem` 多幾種**：`badField`（欄位型別不對，例如 `draft: "yes"`、`description:` 空值、`photos:` 不是清單）、`badFont`、`badInk`、`localImage`（`![](./a.jpg)` 這種照片以外的本機圖片，Astro 找不到檔就建置失敗）、`cannotRead`、`oddDate`。
- **擋下 vs 只提醒**（side agent 提醒 user 要貼舊文章、規則太嚴會卡住每一次發布，連只發照片也不行；agent 改成只擋真的會壞的）：會讓 `astro build` 失敗的（frontmatter 壞、欄位型別、字型、`new Date()` 讀不了的日期、找不到的照片、本機圖片）和規格說要擋的（空標題、找不到的照片，草稿也擋）會停用發布鍵；`astro build` 會過的只提醒、照樣能發布：不認得的 `ink-`（網站上只是不變色）、`oddDate`（讀得了但不是 `2026-12-10T14:30+08:00` 這種形狀，例如 `2026/12/10`、沒加引號的 `2026-13-01` 被 YAML 進位成 2027-01-01）。
- **日期判斷在 app 的 JS 引擎跑**：`new Date(s)` 在 app 裡（macOS 是 WebKit 的 JavaScriptCore）讀不了就擋；網站是 Node（V8）。`2026-02-30` 這種 V8 會進位、JSC 可能說讀不了，會多擋（安全的方向）。反過來「JSC 讀得了、V8 讀不了」的字串沒找到例子，留給審查。
- **找照片的寫法**：除了 `](photo:<id>)`，也認 `](<photo:id>)`、參考式 `[r]: photo:id`、`<img src="photo:id">`。實測網站不會把 HTML `<img>` 換成照片（建置會過、網站上是壞圖），照樣擋。寫在行內程式碼或程式碼區塊裡的 `![](photo:…)` 也會被當成引用（多擋，id 存在就沒事）。
- **「用在」的文章列表**：`App` 另外用 `usePostList` 讀 `list_posts`（開啟、回到前景、從文章模式切出去、發布視窗打開和發布後），不和 `usePosts` 共用狀態（`Posts` 裡那份在打字時每 0.5 秒存檔就更新，`App` 只在看得到編輯欄時需要）。判斷用 `mentions`（和後端擋移除同一條規則），不是 `photosOf`。點了 `App` 送 `jump`（`{ name, seq }`）給 `usePosts`，它重讀列表再走 `choose`（先 flush 目前這篇，衝突時不切）。
- **發布視窗**：打開時先清掉上次的狀態（`snapshot = null`），`syncMain` 失敗也照樣重讀相簿和文章（原本失敗就不重讀）。草稿提醒只列這次要提交（新增或修改）的草稿。
- **`commitMessage`**：`Tally.posts` 拆成 `postsAdded`／`postsUpdated`／`postsRemoved`。改網址在 git 是刪一個加一個，所以訊息會是「新增 1 篇文章、刪除 1 篇文章」。
- **實測（審查重點）**：暫存複本 `site/`（真的 5 張照片）一篇一篇放 27 種寫法跑 `astro build`，沒有「app 說可以、網站建不起來」。app 說可以而且建置過：完整欄位、只有日期、YAML 時間戳（含空格加時區）、小數秒、沒時區、草稿、`<photo:id>`、參考式、HTML img、外部圖片、`/` 開頭的圖片、文字裡的 `photo:`、多的欄位、`cover: ""`、行內程式碼、merge key。擋下而且建置失敗：內文／封面找不到照片、參考式找不到、本機圖片、字型。擋下但建置會過（照規格或保險）：空標題、草稿的 `photos:` 找不到、HTML img 找不到。只提醒：`ink-pink`、`2026/12/10`、`2026-13-01`。
- **測試數字**：vitest 401 → 437（`postCheck` 20、`postUse` 的 `mentions` 共用案例和 `usedIn`、`commitMessage`），e2e:browser 20 → 22 個流程（`post-publish`、`post-used`）。
- **修審查**（`.decisions/audit-posts-links.md`，4 條全修）：
  - 1 參考式圖片（實體字元 `photo&#58;`、跳脫 `photo\:`、定義放在引言／清單裡、`[r]: ./a.jpg`）：內文用 `mdast-util-from-markdown`＋GFM（和網站 remark 同一組）解析，從 `image`／`imageReference`＋`definition` 取網址再判斷。原本的 regex 保留（網站的 `inlineIds` 也掃原始文字，HTML 註解、程式碼裡的也算），兩者聯集。打包多 92 KB（gzip 27 KB），主 chunk 504 KB 超過 Vite 的 500 KB 提醒；本機 app、不走網路，不拆。瀏覽器版的 `decode-named-character-reference` 用 `document` 解具名實體，app（WebView）有，JSC 單獨跑要補一個 stub。
  - 2 `posts/` 子資料夾：`list_posts` 多回 `nested`（子資料夾裡、不是 `.` 開頭的 `.md`，名字是相對路徑去掉 `.md`，例如 `2019/kyoto`），讀不了的放進 `unreadable`（`2019/big5.md`）。發布視窗把 `nested` 一起交給 `problems()`；文章列表不列它們（app 不編輯子資料夾）。
  - 3 日期不靠引擎的 `new Date`：字串只有 `wellFormed` 的 ISO 形狀放行；兩邊引擎實測讀法一樣的少數形狀只提醒（`2026/12/10`、`2026/1/5 9:05`、Jekyll 的 `2019-03-04 10:00:00 +0800`、`2019-03-04 10:00`，月日時分秒要在範圍內）；其他一律 `badDate`。`badDate` 文字改成「網站不一定讀得了」。YAML 時間戳（`Date`）照舊。**user 2026-12-11 看過分界後決定：維持擋下，另開小 PR 在發布視窗加「日期改成標準格式」一鍵轉換。**
  - 4 檔名和 `slug:`：檔名照 Astro 用 `github-slugger` 一段一段轉，轉完是空的（`!!!`、`🎉`）擋 `badName`；`slug:` 有 `.` 或 `..` 段落擋 `badSlug`。
  - **實測**：在暫存 `site/` 複本用審查的 `probe.ts`（加上子資料夾、新日期、`./x`、`🎉`、`_`、參考式連結等 11 個案例）跑 52 次真的 `astro build`：46 個一致，0 個「app 說可以、建置失敗」，6 個 app 多擋（程式碼區塊裡的本機圖片、TOML、數字／`null` 日期、`2026/02/30`、`"2026-02-30T10:00+08:00"`）。打包的 `problems()` 在 JSC 跑：`"December 10, 2026 at 2:30 PM"`、`"2026-12-10T14:30:60"` 都是 `badDate`，Jekyll 日期、`2026/12/10` 是 `oddDate`，參考式案例抓到 `missingPhoto`、`localImage`。
  - 測試數字：vitest 437 → 441，cargo lib 189 → 190，e2e `post-publish` 加子資料夾文章（參考式本機圖片擋下、Jekyll 日期只提醒）。
- **一鍵改日期**（user 2026-12-11 看過日期分界後要的，分支 `feat/post-date-fix`）：發布視窗裡 `badDate`／`oddDate` 那一行多一個「改成 2026-12-10T14:30+08:00」按鈕（`postCheck.ts` 的 `dateFix`）。轉法：只提醒的形狀照字面轉（有 `+0800` 用那個時區，沒有用電腦的時區，秒數不是 0 才留）；YAML 時間戳用網站算出來的那一刻；其他字串用 app 讀到的時間（按鈕上直接顯示結果，user 看了再按）；`2026-02-30…` 這種 ISO 開頭但不合法的不猜（V8 會進位成 3 月 2 日）。只換日期，frontmatter 照表單存檔的規則重寫（會補 `draft: false`）。子資料夾的文章不給按鈕（`save_post` 只收第一層的檔名）。存檔走 `save_post`（帶版本，被外面改過就報錯）；存完 `usePostList` 的 `edits` 加一，`usePosts` 收到後照回到前景的規則重讀，開著的那篇不會接著存成衝突（e2e 拿掉這段會紅）。

## 和規格不一樣、agent 決定的地方（user 沒逐項確認）
- **插入照片的位置**：規格寫「在游標位置插入、自成一段」。游標在一行中間時，照字面會把一句話切成兩段；改成插在游標那一行的行尾之後。游標在行首或空行時就是游標位置。
- **網站的測試文章**：規格寫「`npm run check` 加一篇帶 `+08:00` 和 `+09:00` 的測試文章」。放進 `site/src/content/posts/` 的文章會真的上線（草稿在正式建置不會顯示，就測不到日期）。改成單位 1 用 `node:test` 走「檔案文字 → Astro 的 `parseFrontmatter` → `Date` → `fmtPostDate`」，案例和 app 共用；單位 5 審查時在暫存複本跑一次真的 `astro build`。
- **只動內文時不重寫 frontmatter**：規格寫「frontmatter 固定順序、YAML 註解不保留」。只改內文時 frontmatter 原樣寫回，手寫的格式和註解要等到改了表單欄位才會被整理。
- **原始 HTML 預覽不畫**：見做法比較。
- **`commitMessage` 分新增／更新／刪除文章**：規格沒寫，順手讓發布視窗的訊息準一點（單位 5）。
- **後端也擋已發布文章改網址**：規格只說畫面鎖住；`rename_post` 也回 `Locked`。

## 實作完和上面寫的不一樣的地方
（每個單位做完在這裡補，格式照 `docs/plans/2026-12-09-app-v1.md`。）
