# 匯入 HEIC 和 ComfyUI 生成的圖 Implementation Plan

**Goal:** Mac 和 Windows 都能直接匯入 iPhone 拍的 HEIC；ComfyUI 生成的 PNG 自動認出來，網站上獨立一區 `/renders/`，每張顯示正向 prompt。

**Spec:** `docs/specs/2026-12-16-heic-comfyui-design.md`（user 2026-12-16 定案）。沒有小樣：單元 2 的格狀小標記實作時先出小樣給 user 看（Home 最高原則）。

**Architecture:** 照片處理還是 `src-tauri/src/photo/process.rs` 一條路：`decode` 依格式分流。HEIC 交給新模組 `photo/heic.rs`，它在 Mac 用 ImageIO、在 Windows 用 libheif，對外只有同一組函式（`dimensions`、`decode`），回傳「已轉正、還沒轉色」的 RGB8＋ICC。轉 sRGB、縮圖、WebP、EXIF 都走現有程式，兩個平台只有「解碼」不一樣。ComfyUI 是新的純函式模組 `photo/render.rs`：PNG 文字區塊 → 正向 prompt 或拒絕原因。`identify`（scan）和 `process`（run）都呼叫它，所以「讀不到 prompt」在匯入視窗列表時就是 ✗。網站用 `photo.render` 分成 frames 和 renders 兩組。

## 已實測的前提（2026-12-16，這台 Mac；實驗程式 `/private/tmp/claude-501/s/894437233688/scratchpad/heicx`，暫存）
1. **`sips` 產生的 HEIC 保留 EXIF**：自己產生的 JPEG（Make `Apple`、Model `iPhone 15 Pro`、LensModel `iPhone 15 Pro back triple camera 6.765mm f/1.78`、DateTimeOriginal、Orientation、GPS、Display P3 ICC）`sips -s format heic` 之後，上面每一項都還在（GPS 也在，剛好拿來測「輸出沒有 metadata」）。300×200 的檔約 2 KB。
2. **`kamadak-exif` 0.6 的 `read_from_container` 直接讀得懂 HEIC**：sips 產生的、iPhone 14 Pro Max 和 15 Pro Max 拍的真檔，Make／Model／LensModel／DateTimeOriginal／Orientation 都讀得到。`identify` 和 `read_exif` 不用改讀法。
3. **方向要看 HEIF 容器的 `irot`／`imir`，不看 EXIF 的 Orientation**：
   - sips 和 iPhone 都同時寫 `irot` 和 EXIF Orientation（直拍：EXIF 6、`irot` 也轉 90°）。
   - libheif 的 `decode` 預設會套 `irot`／`imir`／`clap`（回 3024×4032）；`set_ignore_transformations(true)` 才回原始 4032×3024。
   - ImageIO 的 `CGImageSourceCreateImageAtIndex` 回原始方向（4032×3024），`kCGImagePropertyOrientation` 回報 6。
   - **把 EXIF Orientation 改成 1、`irot` 不動**（自己改 bytes 做的檔）：ImageIO 照樣回報 6，libheif 照樣轉。所以 ImageIO 的方向值來自 `irot`，不是 EXIF。HEIF 規格也是這樣規定。
   - 結論：HEIC 一律「解碼器自己轉正」（Windows：libheif 預設；Mac：照 `kCGImagePropertyOrientation` 轉），轉完**不再**套 EXIF 方向，不然直拍會轉兩次。這個改過 EXIF 的檔放進測試，鎖住兩邊都看 `irot`。
4. **顏色**：iPhone 和 sips 的 HEIC 都帶 ICC（`colr` 是 `prof`，536 bytes，Display P3），沒有 nclx。ImageIO 畫進 CGImage 自己的色彩空間時拿到原始 P3 值，`CGColorSpaceCopyICCData` 拿得到同一份 ICC。所以兩邊都交出「原始值＋ICC」，再走現有的 `to_srgb`（lcms2），轉色只有一份實作。
5. **兩個解碼器的差異**（都不轉正、原始值逐像素比）：
   | 檔 | 平均差 | 最大差 | 差超過 8 的比例 | ImageIO | libheif |
   |---|---|---|---|---|---|
   | sips 300×200 色塊 | 0.24 | 103（色塊邊緣，色度升採樣不同） | 0.53% | 170 ms（第一次呼叫） | 2 ms |
   | iPhone 14 Pro Max 4032×3024 | 0.12 | 23 | 0.01% | 946 ms | 217 ms |
   | iPhone 15 Pro Max 5712×3213 | 0.13 | 15 | 0.0003% | 968 ms | 332 ms |

   測試門檻：比**色塊中心**（離邊緣 ≥10 px）的平均色，每個色版差 ≤ 4；不比邊緣。
6. **png crate 讀得到三種文字區塊**：`png` 0.18（`Cargo.lock` 已經有，`image` 帶進來的）`Info` 的 `uncompressed_latin1_text`（tEXt）、`compressed_latin1_text`（zTXt，`get_text()`）、`utf8_text`（iTXt）。IDAT 後面的文字區塊要 `next_frame`＋`finish` 之後才會出現（實作時只讀檔頭會漏）。
7. **ComfyUI 的 `prompt` 是 tEXt**：ComfyUI `SaveImage` 寫 `PngInfo.add_text("prompt", json.dumps(prompt))`。`json.dumps` 預設 `ensure_ascii=True`，中文變成 `中` 這種跳脫，整段是 ASCII，所以 PIL 寫成 tEXt（`png` crate 寫 tEXt 時遇到非 Latin-1 會直接報錯，實測過）。程式還是三種都讀（規格要求）。測試用 `png` crate 自己寫帶 `prompt` 的 PNG。
8. **Windows 的 libheif**（讀 crate 和 vcpkg 原始碼，**沒有在 Windows 上實測**，單元 1 第一步就在 CI 驗）：
   - `libheif-rs` 3.0.0（MIT）／`libheif-sys` 5.3.2（MIT）。在 Windows MSVC 上，`libheif-sys` 的 build.rs 用 `vcpkg` crate 找 `libheif`；設 `VCPKGRS_DYNAMIC=1` 就連 `x64-windows`（DLL）三元組，否則是 `x64-windows-static-md`（靜態）。`vcpkg` crate 會把 DLL 複製到 `OUT_DIR`，cargo 跑 `cargo test`／`cargo run` 時會把它加進 PATH，所以測試和 `tauri dev` 找得到 DLL；打包要另外帶。
   - **vcpkg 的 `libheif` 預設功能 `hevc` 是 x265 編碼器（GPL-2.0）**。一定要裝 `libheif[core,libde265]`（`core` 關掉預設功能），只留 libde265（LGPL-3.0）解碼。`libheif-sys` 的 `embedded-libheif`（cmake 靜態編）會打開 X265 也是靜態連結，不用。
   - `libheif-rs` 的版本功能只決定能呼叫哪些函式（綁定是預先產生的）。用 `default-features = false, features = ["v1_18"]`，不綁死 vcpkg 給的版本。
   - GitHub 的 `windows-latest` 有內建 vcpkg（`VCPKG_INSTALLATION_ROOT`）。編 libheif＋libde265 的時間沒量過，用 vcpkg 的 binary cache（`actions/cache`）避免每次重編，單元 1 量完寫進「不一樣的地方」。
   - 這台 Mac 有 Homebrew 的 libheif 1.21.2，只拿來做實驗和比對，app 在 Mac 不連 libheif。
9. **Mac 的 ImageIO**：`objc2-image-io` 0.3.2（Zlib OR Apache-2.0 OR MIT，`deny.toml` 已允許），`objc2-core-graphics`／`objc2-core-foundation` 0.3.2 已經在 `Cargo.lock`（Tauri 帶進來的）。用到的：`CGImageSource::with_data`、`properties_at_index`（`PixelWidth`、`PixelHeight`、`Orientation`）、`image_at_index`、`CGImage::color_space`、`CGColorSpace::icc_data`、`CGBitmapContextCreate`＋`CGContext::draw_image`（畫進 CGImage 自己的色彩空間，不轉色）。都是 `unsafe`，要寫 `// SAFETY:`。
10. **Linux**：CI 沒有在 Linux 編 Rust（`deny` 只讀依賴圖）。`heic.rs` 在 Mac、Windows 以外編成「回 `Unsupported`」，`libheif-rs` 和 `objc2-*` 都放在 `[target.'cfg(...)'.dependencies]`。
11. 現有的處理：`process` 的 `decode` 只認 `image` crate 的格式；`identify` 用 `with_guessed_format` 判斷，HEIC 現在回 `Unsupported`。`import_tests.rs` 的 `IMG_1.heic`（只有 ftyp 的假檔）、`examples/make-fixtures.rs` 的 `IMG_2231.HEIC`、e2e `import` 都寫死「HEIC 不支援」，單元 1 要改。匯入視窗的小圖讀 EXIF IFD1 的 JPEG，HEIC 的縮圖是另一個 item，讀不到（顯示空格）。
12. 網站：`site/src/lib/photo-audit.ts` 的 `FIELDS` 是**必須有**的欄位清單，多出的 key 也算錯；`render` 要另外列成「可以有」。照片頁連結散在 `photos/index.astro`、`photos/[id].astro`、`cameras/[slug].astro`、`posts/[...slug].astro`、`rehype-photos.ts`（圖檔路徑 `/photos/<id>/<size>.webp` 不變，只有「點進去的頁」要分）。app 格狀的 `cell-label` 和編輯欄的相機那行都用 `photo.model`，生成的圖是空字串，要改。

## 做法比較

### Windows 怎麼解 HEIC
| | A. libheif＋libde265，vcpkg 編成 DLL（**選這個**，規格定案） | B. `libheif-sys` 的 `embedded-libheif` 靜態編 | C. WIC＋微軟 HEVC 擴充功能 |
|---|---|---|---|
| 授權 | LGPL：DLL 可替換就符合 | LGPL 靜態連結要提供可重新連結的目的檔；而且它會打開 x265（GPL） | 要 user 付費或找不到免費版（規格排除） |
| 建置 | CI 和 Windows 開發機要裝 vcpkg | 要 cmake＋整套編譯器，每次乾淨編譯都重編 | 不用編 |
| 打包 | 安裝檔要帶 2 個 DLL | 不用 | 不用 |

### HEIC 的方向
| | A. 解碼器自己轉正，不看 EXIF（**選這個**） | B. 一律不轉正，再照 EXIF 轉 |
|---|---|---|
| 和 HEIF 規格、iPhone、預覽程式一致 | 一致（`irot` 才是真的） | `irot` 和 EXIF 不一致的檔會轉錯 |
| `clap`（裁切） | libheif 會套；ImageIO 的 CGImage 已經是 `ispe` 尺寸 | `ignore_transformations` 會連裁切也不做，Windows 可能多出邊 |
| 程式 | `process` 對 HEIC 不呼叫 `orient` | 現有流程不變 |

### 轉色在哪裡做
| | A. 兩邊都交出原始值＋ICC，走現有 lcms2 `to_srgb`（**選這個**） | B. Mac 直接畫進 sRGB context（CoreGraphics 轉色） |
|---|---|---|
| 兩平台一致 | 同一份轉色程式 | Mac 的 intent／演算法和 Windows 不同，多一層差異 |
| 程式量 | 和 JPEG 同一條路 | 少一點 |

### ComfyUI 在哪一步判斷
| | A. `identify` 和 `process` 都判斷（**選這個**） | B. 只在 `process` |
|---|---|---|
| 匯入視窗 | 列表時就是 ✗「讀不到 prompt：…」，不能勾 | 列成新照片，按匯入才失敗 |
| 重複判斷 | `identify` 的 `make` 是 `ComfyUI`，和寫進 JSON 的一樣（`Origin` 一致） | `identify` 的 `make` 是空字串、`process` 寫 `ComfyUI`，已匯入的判斷永遠對不上 |

### LGPL 的授權說明放哪
規格寫「app 的『關於』或授權頁」。app 現在沒有關於頁，Windows 安裝檔裡附 `THIRD-PARTY-NOTICES.txt`（放在 DLL 旁邊：libheif、libde265 的名稱、版本、授權全文、原始碼網址、「可以換成自己編的同名 DLL」），README 也寫一段。不另外做關於頁（見「agent 決定的地方」）。

## 資料形狀

### 後端
```rust
// photo/heic.rs：Mac 和 Windows 各一份實作，同一組函式
pub fn is_heif(head: &[u8]) -> bool;   // ISO BMFF ftyp，major 或相容品牌是 heic／heix／heim／heis／mif1／msf1；不看副檔名
pub fn dimensions(bytes: &[u8]) -> Result<(u32, u32), ProcessError>;   // 轉正後的寬高，像素額度和 TooLarge 用
pub struct HeifImage { pub image: DynamicImage /* RGB8 或 RGBA8，已轉正 */, pub icc: Option<Vec<u8>> }
pub fn decode(bytes: &[u8]) -> Result<HeifImage, ProcessError>;
// 其他平台：dimensions／decode 都回 ProcessError::Unsupported

// photo/process.rs
fn decode(bytes) -> Result<Decoded, ProcessError>;   // Decoded 多一個 upright: bool；HEIC 時 true，process 就不套 EXIF 方向
fn lens_name(make: &str, lens: Option<String>) -> Option<String>;   // Make == "Apple" 時取結尾的「<數字>mm f/<數字>」，對不上就原樣

// photo/render.rs（純函式）
#[derive(Serialize, Deserialize, specta::Type, Clone, Debug, PartialEq)]
pub struct Render { pub tool: RenderTool, pub prompt: String }
#[derive(Serialize, Deserialize, specta::Type, Clone, Copy, Debug, PartialEq)]
pub enum RenderTool { ComfyUI }
pub enum RenderError { NotJson, NoSampler, Unknown { class_type: String }, Empty, Broken /* 連線指到不存在的節點、迴圈 */ }
pub fn from_png<R: Read + Seek>(source: R) -> Result<Option<Render>, RenderError>;   // 沒有 prompt 區塊 → Ok(None)
fn positive_prompt(prompt_json: &str) -> Result<String, RenderError>;   // 測試主要打這個

// photo/record.rs：PhotoRecord 最後加
#[serde(default, skip_serializing_if = "Option::is_none")]
pub render: Option<Render>,
```
- `render` 沒有時不寫進 JSON：現有照片的 JSON 一個 byte 都不變（`update_text` 的 round-trip 測試照過）。bindings 會是 `render?: Render`。
- 生成的圖：`make: "ComfyUI"`、`model: ""`、鏡頭到 EV 全部 null（PNG 就算有 EXIF 也不讀）、`taken` 用檔案修改時間。`identify` 回的 `Origin` 用同樣的 make，重複判斷不用改規則。
- `ProcessError` 加 `NoPrompt(RenderError)`，訊息「讀不到 prompt：不認得的節點 `easy positive`」這類（`trf!`）。
- 找 prompt 的規則照規格「找正向 prompt」。轉手節點寫成表 `(class_type, 輸出序號) → 輸入名稱`：`FluxGuidance`／`ConditioningSetTimestepRange`／`ConditioningSetArea`／`ConditioningSetAreaPercentage`／`ConditioningSetMask` 的 0 → `conditioning`；`ControlNetApply` 0 → `conditioning`；`ControlNetApplyAdvanced` 0 → `positive`；`CFGGuider` → `positive`、`BasicGuider` → `conditioning`（`SamplerCustomAdvanced` 的 `guider`）。合併節點：`ConditioningCombine`（`conditioning_1`、`conditioning_2`）、`ConditioningConcat`（`conditioning_to`、`conditioning_from`），照這個順序用空行接。字串節點：`PrimitiveString`／`PrimitiveStringMultiline` 取 `value`，`StringConcatenate` 用 `delimiter` 接 `string_a`、`string_b`，`PrimitiveNode` 取 `value`（API 格式通常已經把它的值填進下游，留著防萬一）。走過的節點記下來，遇到迴圈回 `Broken`。
- 取樣節點有好幾個時取 id 數字最小的（id 不是數字的排最後，照字串排）。

### 前端
- `src/ipc/bindings.ts` 重產：`PhotoRecord.render?: Render`。
- `src/renderInfo.ts`（純函式，vitest）：`isRender(p)`、`cameraLine(p)`（生成的圖回 `ComfyUI`，其他照舊 `model · 參數`），格狀 `cell-label` 和編輯欄共用。
- 編輯欄：生成的圖多一塊唯讀 prompt（`<pre>`，等寬、保留換行、可選取）。格狀、照片條、單張的縮圖列：生成的圖加一個小標記（樣式先出小樣）。

### 網站
```ts
// site/src/lib/photos.ts
export interface Render { tool: 'ComfyUI'; prompt: string }
export interface Photo { /* 原本的欄位 */ render?: Render }
export const isRender = (p: Photo) => p.render != null;
export const frames: Photo[];    // 不含生成的圖，Frames、Bodies 用
export const renders: Photo[];   // 只有生成的圖，新到舊
export const pageOf = (p: Photo) => isRender(p) ? `/renders/${p.id}/` : `/photos/${p.id}/`;
export const renderLine = (p: Photo) => `ComfyUI · ${p.width}×${p.height}`;
```
- `photos` 保留（文章用 `getPhoto` 找兩種都要找得到）。所有「點進照片頁」的連結改用 `pageOf`。
- `photo-audit.ts`：`render` 列為可以有的欄位；有的話只能是 `{ tool: "ComfyUI", prompt: <非空字串> }`，多一個 key 就算錯（反目標：workflow、模型路徑不能進 repo）。

## 單元（一個單元一個 PR，照順序）

每個單元：worktree `contact-sheet/.claude/worktrees/<名稱>`、分支 `feat/<名稱>`；先寫會紅的測試 → 實作 → `pnpm build && pnpm test && pnpm test:rust && pnpm lint && pnpm lint:rust && pnpm deny` 全過、`pnpm e2e:browser` 全過、動到網站時 `cd site && npm run check` → 更新 PLAN.md「目前進度」→ commit。兩個單元都標「審查」：commit 後**不開 PR**，交給獨立審查 session（Home pstack「拷問改動」），修完審查再開 PR。介面文字全部 `tr()`，`en.ts` 補英文；後端訊息 `tr!`／`trf!`。

### 1. `heic`：匯入 HEIC（審查）
- **第一步先驗 Windows 建置**（最不確定的地方，先做）：開分支只加 `libheif-rs`（`cfg(windows)`）＋一個解 HEIC 的測試＋CI 的 vcpkg 步驟，push 看 Windows job 能不能編、測試找不找得到 DLL、vcpkg 編多久、有 cache 時多久。不過就停下來把錯誤和選項寫給 user，不要硬改方向。
- `Cargo.toml`：
  ```toml
  [target.'cfg(target_os = "macos")'.dependencies]
  objc2-image-io = { version = "0.3", features = ["CGImageSource", "CGImageProperties"] }
  objc2-core-graphics = { version = "0.3", features = ["CGImage", "CGContext", "CGBitmapContext", "CGColorSpace"] }
  objc2-core-foundation = { version = "0.3", features = ["CFData", "CFDictionary", "CFString", "CFNumber"] }
  [target.'cfg(windows)'.dependencies]
  libheif-rs = { version = "3", default-features = false, features = ["v1_18"] }
  ```
- `photo/heic.rs`（Mac、Windows 兩份，`#[cfg]` 分檔）、`process.rs`（`decode` 分流、`identify`／`pixels` 認 HEIC、`lens_name`、HEIC 不套 EXIF 方向）、`import.rs` 不用改流程。
- CI：
  - 新增 composite action `.github/actions/libheif/action.yml`（只在 Windows 跑）：`vcpkg install libheif[core,libde265]:x64-windows`、設 `VCPKGRS_DYNAMIC=1`、`VCPKG_ROOT`、binary cache（`actions/cache`，key 含 vcpkg commit 和 port 版本）。`test.yml` 的 test（Windows）、`e2e-app`、`release.yml` 的 Windows 都用它。vcpkg 的 commit 固定在 action 裡，不吃 runner 內建版本的變化。
  - 打包：`release.yml` 的 Windows 多一步把 `heif.dll`、`libde265.dll`（實際檔名照 vcpkg 輸出）和 `THIRD-PARTY-NOTICES.txt` 放進 `src-tauri/libheif-dlls/`（gitignored），`tauri-action` 的 args 加 `--config src-tauri/tauri.libheif.conf.json`（`bundle.resources` 指到那個資料夾，Windows 上資源放在 exe 旁邊）。只在打包時加這份設定，平常 `tauri dev`、`cargo test` 不需要那個資料夾。
  - 驗打包：`release.yml` 加 `workflow_dispatch`（不上傳 Releases），單元 1 跑一次，用 7-Zip 列出 NSIS 安裝檔內容，確認兩個 DLL 和授權檔在裡面；缺 DLL 時 app 會整個打不開（不是只有 HEIC 不能用），所以這步一定要過。
- 測試用 HEIC：`src-tauri/tests/fixtures/heic/`，用新的 `examples/make-heic.rs`（`cargo run --example make-heic`，只在 Mac 能跑，呼叫 `sips`）從自己產生的 JPEG 轉，產生後提交進 repo（Windows 產生不了）：
  - `landscape.heic`：300×200，四角不同色塊、Apple EXIF（含 GPS）、Display P3 ICC。
  - `portrait.heic`：同上但 Orientation 6（sips 會寫 `irot`）。
  - `irot-only.heic`：`portrait.heic` 把 EXIF Orientation 改成 1（`irot` 還在），鎖住「看 `irot` 不看 EXIF」。
  - `broken.heic`：`landscape.heic` 截掉後半。
  - `make-fixtures.rs` 的 `IMG_2231.HEIC` 改成複製 `portrait.heic`（e2e 用），另加一個假的 `IMG_2231.MOV`（ftyp 品牌 `qt  `）。
- Rust 測試（Mac、Windows 的 CI 都跑同一組，不分平台寫期望值）：
  - `is_heif`：六個品牌、`.MOV`（`qt  `）、`avif`、只有 4 bytes、副檔名不影響。
  - `identify`：`Origin` 的時間、檔名、`Apple`、`iPhone 15 Pro`；`irot-only` 和 `portrait` 的 `Origin` 一樣。
  - `process`：`landscape` 300×200、`portrait`／`irot-only` 都是 200×300；轉正後四個色塊在對的角落（色塊中心平均色每色版差 ≤ 4，期望值寫成 sRGB，等於驗了轉色）；lens 存 `6.765mm f/1.78`；輸出 WebP 全部 `!webp_has_metadata`；原圖 bytes 和修改時間處理前後一樣；`broken.heic` 回 `Decode` 錯誤不 panic。
  - `pixels` 和 `dimensions`：轉正後的寬高。
  - `lens_name`：`iPhone 15 Pro back triple camera 6.765mm f/1.78`、`iPhone 15 Pro front camera 2.69mm f/1.9`、`iPhone 8 back camera 3.99mm f/1.8`、`iPhone 13 back dual wide camera 5.1mm f/1.6`、`f/2.2`；結尾對不上的 Apple 鏡頭原樣；`RICOH` 的鏡頭原樣；`lens` 是 null 照樣 null。
  - `import`：`scan` 把 HEIC 列成 New（原本 `IMG_1.heic` 那個測試改用真的 fixture；只有 ftyp 的假檔改成 Unsupported 帶解碼錯誤）、`.MOV` 是 Unsupported；`run` 匯入 HEIC 寫出 JSON 和 WebP。
  - 其他平台：`#[cfg(not(any(target_os = "macos", windows)))]` 的測試確認 `decode` 回 `Unsupported`（CI 跑不到，clippy 編得到就好）。
- e2e `import`：原本「HEIC 顯示 ✗」改成 HEIC 匯入成功、格狀多一張直的；`.MOV` 顯示 ✗。
- README：「Windows 上從原始碼編譯」一節：裝 vcpkg、`vcpkg install libheif[core,libde265]:x64-windows`（**不要**裝預設功能，會帶 GPL 的 x265）、設 `VCPKG_ROOT`、`VCPKGRS_DYNAMIC=1`。從 Releases 下載安裝檔的人不用。授權說明一段。
- 審查重點：原圖只讀（ImageIO 用 `with_data` 讀已經讀進記憶體的 bytes，不開 URL）；兩平台同一張檔的尺寸、方向、時間、機型一致；HEIC 不會轉兩次；`unsafe` 和 CF 物件的生命週期（rayon 多執行緒同時呼叫 ImageIO，需不需要 `autoreleasepool`）；10-bit HEIC（`heif-enc -b 10` 在 Mac 上產生一張試，libheif 要 8-bit 輸出時會不會失敗）；超大 HEIC 的 `TooLarge` 在解碼前就擋；DLL 打包和 x265 沒有被帶進來（vcpkg 的 `installed/x64-windows/bin` 列一次）。

### 2. `renders`：ComfyUI 生成的圖（審查；app 的小標記先出小樣給 user）
- 後端：`photo/render.rs`（+`render_tests.rs`）；`Cargo.toml` 加 `png = "0.18"`（已在 `Cargo.lock`）；`record.rs` 的 `render`；`process.rs` 和 `identify` 在 PNG 時呼叫 `render::from_png`；`ProcessError::NoPrompt`；`pnpm bindings`。
- Rust 測試（`test_images.rs` 加 `png_with_text(keyword, text, kind: Text | Ztxt | Itxt)`）：
  - 規格「怎麼驗」的每一條：SD（`CheckpointLoaderSimple`→`CLIPTextEncode`→`KSampler`）、Flux 兩種（`CLIPTextEncodeFlux` 的 `t5xxl`；`CLIPTextEncode`→`FluxGuidance`→`BasicGuider`→`SamplerCustomAdvanced`）、`PrimitiveString`／`StringConcatenate` 連進來、兩個 KSampler 取 id 小的（`"10"` 和 `"9"` 要取 9）、`ConditioningCombine` 用空行接、`ControlNetApplyAdvanced` 轉手；拒絕：不認得的節點（訊息帶 `class_type`）、沒有取樣節點、prompt 全是空白、不是 JSON、連線指到不存在的節點、兩個節點互相連（迴圈）。
  - `prompt` 放在 tEXt、zTXt、iTXt、IDAT 後面都讀得到；key 是 `workflow` 不是 `prompt` 的不算。
  - JSON 裡的 `中文` 解成中文；前後空白去掉、中間換行保留。
  - 沒有 `prompt` 區塊的 PNG（現有 `png_rgba` 測試圖、`IMG_5181.PNG` 這種）：記錄和現在一模一樣、沒有 `render` key。
  - 生成的圖的 JSON：只多 `render`（`tool`、`prompt` 兩個 key）；`make` 是 `ComfyUI`、`model` 空字串、參數全 null；寫出的檔案裡找不到 negative prompt、checkpoint 名稱、seed 等測試資料裡放的字串。
  - `import`：生成的圖 `scan` 是 New；讀不到 prompt 的是 Unsupported、reason 帶節點名稱；`run` 之後 `unknown_cameras` 是空的；同一張再 `scan` 是 Duplicate。
  - 舊的照片 JSON（沒有 `render`）讀進來再 `update_text` 寫回，bytes 一樣。
- 網站：`photos.ts`（`frames`、`renders`、`pageOf`、`renderLine`）；`photos/index.astro`、`cameras/*` 改用 `frames`；`photos/[id].astro` 只產 frames 的頁；新增 `renders/index.astro`、`renders/[id].astro`（和照片頁共用版面；相機參數那行換成 `renderLine`，說明下面 `<pre class="prompt">`，上一張／下一張和編號只在 renders 之間）；`Base.astro` 導覽在 Bodies 後面加 Renders；`posts/[...slug].astro`、`rehype-photos.ts` 用 `pageOf`；`photo-audit.ts` 收 `render`。
- 網站測試（`node:test`）：`frames`／`renders`／`pageOf` 的純函式；`photo-audit` 收合法的 `render`、擋多一個 key 的 `render`、擋 `prompt` 空字串。`npm run check` 的建置驗證：在暫存 `site/` 複本放一張生成的圖的 JSON＋WebP 和一篇用到它的文章（不是草稿，草稿在正式建置不會出現），跑 `astro build`，確認 `dist/renders/<id>/index.html` 有 prompt、`dist/photos/<id>/` 沒有這頁、`dist/photos/index.html` 和 `dist/cameras/` 裡找不到這個 id、文章頁的連結是 `/renders/<id>/`。（不在 repo 的 `site/src/data/photos/` 放測試資料，那會真的上線。）
- app：`src/renderInfo.ts`（+test）；`Grid.tsx` 的 `cell-label`、`EditPanel.tsx` 的相機那行用 `cameraLine`；編輯欄唯讀 prompt；格狀／照片條／單張縮圖列的小標記。**小標記先做兩三種樣式的小樣**（`design/` 下一個 html，或 e2e `shot()` 截圖），給 user 選了再寫進元件。
- e2e：新流程 `render`：匯入一張生成的圖（fixture 由 `make-fixtures.rs` 產生）→ 格狀那格有標記 → 單張編輯欄顯示 `ComfyUI` 和 prompt、prompt 不能編輯 → 改標題 → 發布視窗列出這張；匯入一張讀不到 prompt 的圖 → ✗ 和節點名稱。
- 審查重點：prompt 解析（各種連法、惡意或超大的 JSON 會不會卡住或 panic：節點數上限、遞迴深度）；生成的圖不會出現在 Frames、Bodies、`/photos/<id>/`；一般 PNG 不會被誤認或被拒絕；JSON 裡沒有 prompt 以外的 ComfyUI 資料；文章裡的生成圖連到 `/renders/`。

## 和規格不一樣、agent 決定的地方（user 沒逐項確認）
- **HEIC 的方向看 `irot`，不看 EXIF**：規格寫「依 EXIF 方向轉正」。實測 iPhone 兩者一致，但兩者不一致時 HEIF 規格、ImageIO、libheif 都以 `irot` 為準；照 EXIF 會讓直拍轉兩次或轉錯。
- **授權說明放安裝檔裡的 `THIRD-PARTY-NOTICES.txt`＋README**：規格寫「app 的『關於』或授權頁」，app 沒有關於頁，為了兩個 DLL 加一頁不划算。user 想要 app 裡看得到再加。
- **HEIC 在匯入視窗沒有小圖**：HEIC 的縮圖不在 EXIF IFD1，現在的讀法拿不到，顯示空格（和沒有內嵌縮圖的 JPEG 一樣）。要的話之後用平台解碼器讀縮圖 item。
- **讀不到 prompt 的圖在列表時就是 ✗**（`identify` 就判斷），不是按了匯入才失敗：這樣重複判斷的 `make` 才對得上。
- **網站的生成圖測試在暫存複本跑**：規格寫「`npm run check` 測試資料放一張生成的圖」。放進 repo 的 `site/src/data/photos/` 會真的上線，改成 `node:test` 測純函式，加上在暫存 `site/` 複本跑一次真的 `astro build`（和文章編輯器計畫同樣的做法）。
- **Mac 以外、Windows 以外不支援 HEIC**：規格已寫；Linux 只有 lint，沒有影響。

## 實作完和上面寫的不一樣的地方
（每個單元做完在這裡補，格式照 `docs/plans/2026-12-09-app-v1.md`。）

### 1. `heic`（2026-12-16，分支 `feat/heic`）
- **vcpkg 固定在 master `8d993c1`（2026-12-16，libheif 1.23.7），不是正式版**：最新正式版 2026.10.16 的 libheif（1.23.5）把 libde265 當必要依賴，沒有 `libde265` 這個功能，`libheif[core,libde265]` 直接報「libheif has no feature named libde265」（CI 第一次就這樣失敗）。12-10 之後 master 才把它改成可選功能。README 寫明 vcpkg 要夠新、舊的先 `git pull`。
- **CI 時間**：vcpkg 第一次裝 libheif＋libde265 約 4–5 分鐘（239 秒、314 秒）。原本用 `actions/cache` 只在整個 job 成功時才存，前幾次 job 失敗所以沒存到；改成 `cache/restore`＋裝完馬上 `cache/save`。有快取時 vcpkg 從 binary cache 還原 4 個套件，整步 10 秒。**快取 key 帶 runner 映像版本 `ImageVersion`**（修審查後）：vcpkg 的 ABI hash 含工具版本，映像換版時舊 key 命中卻還原 0 個套件、重編 348 秒，又因為命中而不存。現在每週映像換版時第一次會重編一次。
- **DLL 找不找得到**：`cargo test`／`cargo run`（`pnpm tauri dev`）找得到（`vcpkg` crate 把 DLL 複製到 `OUT_DIR`，cargo 加進 PATH）。直接執行編好的 exe 找不到，會以 0xC0000135 結束：`e2e:browser` 的 bridge 和 `e2e-app` 的 app 都是這樣。composite action 把 vcpkg 的 `installed/x64-windows/bin` 加進 `GITHUB_PATH`；README 叫 Windows 開發者自己加 PATH。`e2e/run.ts` 是 Home 產生的檔，沒有改。
- **打包**：vcpkg 輸出的 DLL 是 `heif.dll`、`libde265.dll`（`bin` 裡只有這兩個，沒有 x265）。`scripts/libheif-bundle.ps1` 把它們複製到 `src-tauri/libheif-dlls/`（gitignored），`THIRD-PARTY-NOTICES.txt` 由開頭說明 `src-tauri/windows/third-party-notices.txt`＋vcpkg 裝好的版本號＋兩個 port 的 `share/<port>/copyright`（授權全文，跟著實際版本）組成。`src-tauri/tauri.libheif.conf.json` 用 resources 的對照寫法把三個檔放在 exe 旁邊。實測（在分支上暫時讓 push 觸發 `release.yml`，`tagName` 只在 tag 時給，沒有建 Releases）：7-Zip 列出 NSIS 安裝檔有 `contact-sheet.exe`、`heif.dll`、`libde265.dll`、`THIRD-PARTY-NOTICES.txt`，沒有 x265。這個檢查留在 `release.yml`，每次打包都跑；`workflow_dispatch` 要合進 main 才按得到。
- **安裝後的 app 實際開起來**沒有在 CI 測：`e2e-app` 用 PATH 找 DLL（過了），安裝目錄是 DLL 放 exe 旁邊（Windows 預設搜尋順序第一個）。user 第一次在 Windows 裝新版時確認。
- **有 alpha 的 HEIC 保留透明，和 PNG 一樣**（修審查後；原本兩邊都只交 RGB，結果 Mac 透明處變黑、libheif 變成底下的顏色，並不一致）：`HeifImage.image` 改成 `DynamicImage`。ImageIO 有 alpha 時畫進 premultiplied RGBA 再自己還原；libheif `has_alpha_channel()` 時要 RGBA。完全透明的地方兩邊底下的顏色不同（Mac 是 0），但看不到。iPhone 的 HEIC 沒有 alpha。
- **Mac 遇到不是 RGB 的色彩空間**（例如灰階 HEIC）時畫進 sRGB、不帶 ICC。
- **只有 nclx、沒有 ICC 的 HEIC**（非 Apple 的手機可能這樣）：**兩平台顏色不一樣**。ImageIO 會給一份從 nclx 合成的 ICC，libheif 的 `color_profile_raw()` 是 `None`，Windows 就當成 sRGB。審查實測 P3 原色的 nclx：Mac `[250,0,0]`、Windows 推論 `[230,30,30]`，每個色版差 20–30。sRGB 原色的 nclx 兩邊一樣。iPhone 和 sips 都是 `prof`，不受影響；遇到再做（libheif 讀 nclx 轉 ICC）。
- **`identify` 對 HEIC**：讀整個檔，先 `heic::dimensions` 確認解得開（只有 ftyp 的假檔、截斷的檔在列表時就是 ✗「無法讀取這張照片」），EXIF 用 `kamadak-exif`。規格寫的「EXIF 讀不到時退回平台解碼器給的屬性」沒做：測過的 sips 和 iPhone 真檔 kamadak 都讀得到；讀不到時和其他格式一樣用檔案修改時間、廠牌機型空白。
- **認 HEIC 看前 256 bytes 的 ftyp**（`is_heif` 只看 ftyp 盒子裡的品牌，盒子外面的不算）。**有 `avif`／`avis` 品牌就不算**（修審查後）：真的 AVIF 都帶相容品牌 `mif1`，原本 Mac 會匯入成功、Windows 沒有 AV1 解碼器會失敗。AVIF 照規格是「不支援」。
- **主圖看 `pitm`**（修審查後）：Mac 原本固定拿第 0 張，改用 `CGImageSourceGetPrimaryImageIndex`，和 libheif 的 `primary_image_handle()` 一樣。iPhone 的單張 HEIC 主圖本來就是第 0 張。
- **鏡頭名稱**：只有「結尾兩個字是 `<數字>mm f/<數字>`」才縮短；只有 `f/2.2` 或結尾對不上的原樣留著。
- **10-bit HEIC**（`heif-enc -b 10`，nclx）：libheif 要 8-bit RGB 時直接降成 8 bits；ImageIO 的 CGImage 是 10 bpc，畫進 8-bit context 也沒問題。都沒有失敗。只在本機試，沒有放進測試（產生要 x265，fixture 也只有 Mac 能做）。
- **rayon 同時處理**：本機同一張 iPhone 真檔 16 張平行 `process` 全部成功（11.6 秒），沒加 `autoreleasepool`（objc2 的 CF 物件都是 `CFRetained`，沒有 autorelease）。
- **iPhone 真檔**（本機 `IMG_7187.heic`，沒提交）：5712×3213、Apple、iPhone 15 Pro Max、鏡頭 `6.765mm f/1.78`、四種尺寸，dev 版一張 2.3 秒。
- **測試期望值**：轉色後的色塊中心值（`RED [251,0,0]`、`GREEN [0,204,0]`、`BLUE [17,61,229]`）和 CoreGraphics 自己轉 sRGB 的結果在 4 以內，黃色 `[248,209,1]` 用 lcms2 的結果。Mac 和 Windows 跑同一組期望值都過。
- 檔案：`photo/heic.rs`（`is_heif`、`HeifImage`）＋`photo/heic/imageio.rs`／`libheif.rs`／`unsupported.rs`（`#[path]` 依平台選一個）；測試 `photo/heic_tests.rs`、`import_tests.rs` 加三條。
- **審查（`.decisions/audit-heic.md`，6 條）的處理**：1 主圖、2 AVIF、3 alpha、4 快取 key 修了（上面各條），1–3 先寫會紅的測試（`the_primary_image_is_used_even_when_it_is_not_the_first`、`other_iso_files_are_not_heif` 加真檔品牌組合、`avif_is_unsupported`、`transparent_heic_keeps_its_alpha_like_png`），fixture `two-primary-second.heic`、`corners.avif`、`rgba.heic`、`rgba.png` 是審查用 `heif-enc` 產生的色塊圖（`make-heic` 只用 sips，沒有擴充：產生要 Homebrew 的 `heif-enc` 加改 bytes，檔案很小直接提交）。6 nclx 只改這份文件（上面那條）。
- **5 `ispe` 寫錯的壞檔不修**：Mac 的 CGImage 本身就照 `ispe` 報尺寸，Mac 這邊看不出真正的編碼尺寸；只在 Windows 擋會變成 Windows ✗、Mac ✓，一樣不一致。只有壞檔或惡意檔會這樣，不 panic、不卡死（16383² 在 `MAX_PIXELS` 以內，debug 13.7 秒），超過額度的照樣在解碼前擋。
- **改壞檢查**：HEIC 也套 EXIF 方向 → `portrait_is_turned_upright_once` 紅（`irot-only` 的 EXIF 是 1，抓不到雙轉，靠 portrait 抓）。

### 2. `renders`（2026-12-16，分支 `feat/renders`）
- **小標記 user 選 A：右上角琥珀色小字牌「GEN」**（小樣 `design/render-marker.html`，三種：A 字牌、B 折角、C 底線）。格狀、單張縮圖列、文章模式照片條都有；有「待發布」紅點時字牌往左讓一格，紅點留在最右。「GEN」不翻譯，滑過去的提示是 `tr("{tool} 生成的圖")`。
- **`from_png` 自己掃 PNG 區塊找 `prompt`，不用 `png::Decoder`**（修審查後改；原本是 `png` 的 `read_info`＋`finish()`，讀不了就回 `Ok(None)` 照一般 PNG 處理）：簽章對了就一個區塊一個區塊往下讀，不檢查 CRC，tEXt／zTXt／iTXt 只讀 keyword 那幾個 bytes，不是 `prompt` 就 seek 過去，IDAT 也是 seek 過去不解壓，遇到 IEND 或檔案結束就停。找到第一個 `prompt` 區塊就照常解析，解析失敗（包括區塊被截斷）就拒絕。所以區塊 CRC 錯、IDAT 後截斷、後面接一個超過 64 MB 的 `workflow` 的生成圖，都照樣是生成圖或被拒絕，不會變成一般照片進 Frames。`png` 改成只在測試用（`dev-dependencies`），解壓直接用 `fdeflate`（原本就在 `Cargo.lock`，`png` 帶進來的）。原本 tEXt 優先於 zTXt、iTXt，現在是檔案裡第一個 `prompt` 區塊。zTXt／iTXt 解壓失敗、iTXt 不是 UTF-8 算 `NotJson`。
- **生成的圖完全不讀 EXIF**（PNG 的 eXIf 也不看）：`make` 固定 `ComfyUI`、其他參數 null、時間一律用檔案修改時間，`identify` 和 `process` 同一個 `Shot::of`。
- **找 prompt 的上限**：往回找的深度 64 層、總共走 10,000 個節點，超過就是 `Broken`（實測：60 層 `ConditioningCombine` 兩邊接同一個節點、10 萬個 `FluxGuidance` 串成一條，都馬上回 `Broken`，不會卡住或 stack overflow）。JSON 本身的巢狀深度由 serde_json 的 128 層上限擋。
- **大小上限**（修審查後加）：`prompt` 區塊（tEXt 的原始長度、zTXt／iTXt 解壓後）最多 16 MiB（`MAX_PROMPT_BLOCK`），超過回 `TooLarge`「prompt 區塊超過 16 MiB」；解壓用 `fdeflate::decompress_to_vec_bounded`，解到上限就停。組出來的 prompt（每段文字、每個合併節點、`StringConcatenate` 的結果）最多 64 KiB（`MAX_PROMPT_LEN`），超過回 `TooLong`「組出來的 prompt 超過 64 KiB」。正常的 prompt 頂多幾 KB；ComfyUI 的 `prompt` JSON 一般幾十 KB，16 MiB 留給節點裡塞了 base64 圖的工作流程。每一段都先擋，所以每次回傳的字串都不超過 64 KiB，最多走 10,000 個節點，最壞約搬 1.3 GB 的記憶體（不是同時佔用），實測馬上回錯誤。
- **連線的輸出序號不是 0 就算不認得**：`ControlNetApplyAdvanced` 的第 1 個輸出是 negative，接到 positive 時回「不認得的節點 `ControlNetApplyAdvanced`」，不會把 negative 當 prompt。連線的節點 id 只接受字串（ComfyUI API 格式都是字串）。
- **合併節點空的那段不留空行**；`StringConcatenate` 沒有 `delimiter` 時直接接起來。
- **網站純函式放 `site/src/lib/render.ts`**（不是 `photos.ts`：`photos.ts` 用 `import.meta.glob`，`node:test` 跑不了）。`photos.ts` 匯出 `frames`、`renders`。多一個 `cameraName`：文章頁的相機欄、文末印樣、Markdown 裡的照片說明，生成的圖顯示 `ComfyUI`（原本會是 `Unknown`）。
- **網站右上角的「N FR · M BODY」只算 frames**，生成的圖不算進張數也不算機身。
- **單張頁抽成 `site/src/components/SingleFrame.astro`**，`/photos/[id]` 和 `/renders/[id]` 都只是外殼。生成圖的單張頁中間連結是「Renders」（回 `/renders/`），照片還是機身。`/renders/` 格子下片邊印「日期 · 寬×高」。
- **app 資訊欄是「ComfyUI · 寬×高」**（和網站一樣），下面「Prompt（唯讀）」是 `<pre>`，可以選取、不能改，太長時捲動（最高 30% 視窗）。
- **e2e**：`make-fixtures` 把兩張生成圖放在 `renders/` 子資料夾（選資料夾只看第一層，`import` 流程的張數不變）；`import` 流程比對原圖時改成連子資料夾一起比。新流程 `render`。
- **網站實測**（暫存 `site/` 複本，放一張生成圖的 JSON＋WebP 和一篇非草稿文章當封面、`photos:`、內文）：`npm run build`（含 `verify-photos`）過；`dist/renders/<id>/` 有 prompt（`<in>` 有跳脫）和 `ComfyUI · 寬×高`；沒有 `dist/photos/<id>/`；`/photos/`、`/cameras/` 找不到這個 id；文章裡的連結是 `/renders/<id>/`；導覽有 Renders；狀態列 9 FR（10 張裡 1 張是生成圖）。
- **審查（`.decisions/audit-renders.md`，4 條）的處理**：
  - 1 zTXt／iTXt 解壓沒有上限（1 MB 的檔 1.47 GB 記憶體）、2 `ConditioningCombine`／`StringConcatenate` 接同一個節點讓 prompt 翻倍（1 MB 的檔組出 1 GB 的 prompt 還被接受）：修了，上面「大小上限」。先寫會紅的測試 `a_compressed_prompt_bomb_is_refused`、`an_oversized_plain_prompt_block_is_refused`、`a_fan_out_cannot_blow_up_the_prompt`、`one_huge_text_is_too_long`。
  - 3 讀不了的 PNG 讓生成圖變成一般照片：修了，上面「`from_png` 自己掃 PNG 區塊」。**這條改了原本 agent 的決定，user 還沒確認**。先寫會紅的測試 `a_prompt_block_with_a_bad_crc_still_counts`（IDAT 前、後）、`a_prompt_before_a_huge_block_still_counts`（65 MiB `workflow`）、`a_cut_off_prompt_block_is_refused`、`process_tests::a_render_with_a_damaged_prompt_block_does_not_become_a_photo`；`other_broken_blocks_do_not_hide_the_prompt` 原本就過，留著防退步。
  - 4 `CLIPTextEncodeSDXL` 等不認得：不修。照規格是拒絕＋寫出節點名稱；等 user 用自己 ComfyUI 的真圖試，被拒的節點再加。
- **user 第一張真圖（2026-12-16，Qwen Image 2.1）**：正向 prompt 在 `TextEncodeQwenImage21` 的 `prompt`（輸出 0 是 positive、1 是 negative，`negative_prompt` 在同一個節點），原本被拒絕「不認得的節點」。加進 `TEXT_ENCODERS`，測試 `qwen_image_text_encoder_reads_prompt_not_negative_prompt`（先紅）。真圖重跑：`identify`／`process` 都是 `ComfyUI`，prompt 1,428 bytes，和 JSON 的 `prompt` 一樣，不含 `negative_prompt`。真圖沒有提交。
  - 用審查的 probe（release）重跑：`ztxt-1g`／`itxt-1g` 13 ms、22 MB 回 `TooLarge`（原本 7 秒、1.47 GB）；`fanout-1g` 4 ms 回 `TooLong`（原本 17 秒、1.7 GB 而且接受）；`crc-before`、`crc-after`、`huge-workflow`、`other-before-prompt-after` 都是 `ComfyUI`、有 prompt；`truncated-after` 回 `NotJson`；`deep` 回 `NotJson`。72 MB、8,790 個 IDAT 的一般 PNG `identify` 4.5 ms。`make.py` 的 4 GB 版沒跑。
