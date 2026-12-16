# 匯入 iPhone 照片（HEIC）和 ComfyUI 生成的圖

日期：2026-12-16。grill-me 定案（user 2026-12-16）。

## 為什麼做
- iPhone 預設拍 HEIC，現在匯入視窗把它列成「不支援的格式」，要先在別的軟體轉成 JPEG。
- ComfyUI 生成的 PNG 沒有 EXIF，現在匯入會被當成「不認得的機型」的相機照片，混進 Frames 和 Bodies，看的人分不出哪張是拍的；而真正想給人看的 prompt 沒地方放。

## 目標
1. Mac 和 Windows 都能直接匯入 iPhone 拍的 HEIC，不用付費元件。
2. ComfyUI 生成的圖自動認出來，網站上獨立一區「Renders」，每張顯示正向 prompt。

## 做
- 單元 1 HEIC：Mac 用 ImageIO 解碼，Windows 用 libheif＋libde265；iPhone 鏡頭名稱縮短。
- 單元 2 ComfyUI：從 PNG 的 `prompt` 文字區塊找出正向 prompt；網站加 `/renders/`；app 顯示標記和 prompt。

先做單元 1，再做單元 2。一份規格、一份計畫。

## 不做
- Live Photo 附帶的 `.MOV`（列為不支援）、ProRAW `.DNG`、HDR 增益圖（只輸出一般亮度範圍）。連拍或多張的 HEIC 只取主圖。
- Windows 上用系統的 WIC／微軟 HEVC 擴充功能（要付費，免費的「裝置製造商版」商店搜不到、隨時可能下架）。
- ComfyUI 以外的生成工具（A1111、Midjourney…）。資料欄位留來源工具名稱，之後要加再加。
- 反向 prompt、checkpoint、LoRA、seed、steps、cfg、sampler、workflow：都不讀、不存、不顯示（user：「主要只在意 prompt」）。
- 手動把一張圖標成「生成的」。
- 依模型分類的頁面、讓人下載 workflow。
- 存原圖：和現在的照片一樣，只存四種尺寸的 WebP 和一份 JSON。

## 反目標（絕不能發生）
- 原圖被改到或弄丟（app 只讀原圖，HEIC、PNG 都一樣，測試比對處理前後 bytes 和修改時間）。
- HEIC 的 GPS 或其他 metadata 跟著 WebP 上網站（沿用 `webp_has_metadata` 的檢查）。
- 生成的圖出現在 Frames、Bodies，或被當成相機列進「不認得的機型」。
- 一般 PNG（例如現有的 `IMG_5181.PNG` 這類相機或截圖 PNG）被誤認成生成的圖、或被拒絕匯入。
- 帶 ComfyUI 資料但找不到 prompt 的圖被匯入成沒有 prompt 的生成圖。
- 模型檔路徑、本機資料夾、workflow 進到 repo（只存 prompt 文字）。
- Mac 和 Windows 讀同一張 HEIC 得到不同的尺寸、方向、拍攝時間或機型。

## 行為

### 單元 1：HEIC

#### 認得 HEIC
- 檔頭是 ISO BMFF `ftyp`、品牌是 `heic`／`heix`／`heim`／`heis`／`mif1`／`msf1` 的檔，副檔名大小寫都算（`.HEIC`、`.heif`）。
- `scan` 讀檔頭和 EXIF 算 id，和現在一樣：拍攝時間、檔名、廠牌、機型。HEIC 的 EXIF 用 `kamadak-exif` 讀（它認得 HEIF 容器）；讀不到時退回平台解碼器給的屬性。
- 解碼後照現在的流程：轉 sRGB（iPhone 是 Display P3，帶 ICC）、依 EXIF 方向轉正、縮成 640／960／1280／2048 WebP、模糊佔位圖、主色。

#### 解碼器
- Mac：ImageIO（`CGImageSource`），系統內建。
- Windows：libheif＋libde265，CI 用 vcpkg 編，以 DLL 動態連結放進安裝檔（LGPL-3.0 要求可替換）。app 的「關於」或授權頁列出兩個函式庫的授權條款和原始碼連結。`deny.toml` 照需要放行綁定 crate 的授權。
- 其他平台（Linux 只跑 CI 的 lint 等）：HEIC 列為不支援，照樣能建置。
- 解碼失敗：匯入視窗那張 ✗，寫出原因；不影響同批其他照片。

#### iPhone 鏡頭名稱
- EXIF 的 LensModel 像 `iPhone 15 Pro back triple camera 6.765mm f/1.78`：只留結尾的「焦距 光圈」，存成 `6.765mm f/1.78`。前面的機型和「back triple camera」拿掉。
- 只處理 `Make` 是 `Apple` 的照片；其他相機的鏡頭名稱不動。
- 新機型照現在的流程列進「不認得的機型」，user 自己加進 `site/src/data/cameras.json`。

### 單元 2：ComfyUI

#### 判斷
- 只看 PNG。PNG 的文字區塊（`tEXt`／`iTXt`／`zTXt`）有 key 為 `prompt`、內容是 ComfyUI API 格式的 JSON（`{ "<節點 id>": { "class_type": "...", "inputs": { ... } } }`）→ 是生成的圖。
- 沒有這個區塊 → 一般照片，和現在一樣匯入。
- 有這個區塊但找不到正向 prompt → **拒絕匯入**：匯入視窗那張 ✗「讀不到 prompt」，認不得的節點寫出 `class_type`（例：「讀不到 prompt：不認得的節點 `easy positive`」）。

#### 找正向 prompt
- 找取樣節點：`KSampler`、`KSamplerAdvanced`、`SamplerCustom`、`SamplerCustomAdvanced`（Flux 的 positive 從它的 `guider`／`CFGGuider`／`BasicGuider` 的 `conditioning` 或 `positive` 進來）。有好幾個時取 id 數字最小的那個；沒有取樣節點就拒絕。
- 從 positive 輸入沿著連線（`[節點 id, 輸出序號]`）往回找：
  - `CLIPTextEncode` → 取 `text`。
  - `CLIPTextEncodeFlux` → 取 `t5xxl`。
  - 只是轉手的節點（`FluxGuidance`、`ConditioningSetTimestepRange` 這類有一個 conditioning 輸入、一個輸出）→ 繼續往回找；清單寫在程式裡，之後遇到再補。
  - `text` 是連線時，接受 ComfyUI 內建的字串節點（`PrimitiveNode` 的值、`PrimitiveString`、`PrimitiveStringMultiline`、`StringConcatenate`）繼續往回找。
  - `ConditioningCombine`、`ConditioningConcat` 這類有兩個以上來源的：依輸入順序把找到的文字用空行接起來。
  - 其他節點 → 拒絕，錯誤訊息寫它的 `class_type`。
- prompt 前後空白去掉；去掉後是空字串也算讀不到。

#### 存什麼
- 照片 JSON 多一個欄位 `render`：`{ "tool": "ComfyUI", "prompt": "<正向 prompt>" }`。一般照片沒有這個欄位（網站和 app 都把沒有當成 null）。
- `make` 存 `ComfyUI`、`model` 空字串；鏡頭、焦距、光圈、快門、ISO、EV 都是 null。
- 拍攝時間用檔案修改時間（PNG 沒有 EXIF 時現在就是這樣），app 裡可以改。
- 重複判斷沿用現在的規則（時間＋檔名＋廠牌＋機型）。
- 不存 workflow、模型名稱、seed 等任何其他東西。

#### 網站
- 導覽在 Bodies 後面加「Renders」，網址 `/renders/`。
- `/renders/`：格狀列表，新到舊，和 Frames 同樣的格子。
- `/renders/<id>/`：單張頁，版面同 `/photos/<id>/`，差別：
  - 原本相機參數那行改成 `ComfyUI · 1024×1536`（寬×高）。日期和編號那行照舊，編號只在 renders 之間算。
  - 標題、說明之後放 prompt，等寬字，保留換行。
  - 上一張／下一張只在 renders 之間切換；中間的連結回 `/renders/`。
- Frames（`/photos/`）、Bodies（`/cameras/`）、`/photos/<id>/` 不含生成的圖。
- 文章可以用 `![](photo:<id>)` 放生成的圖，也能當 `cover`、放進 `photos:`；點進去連到 `/renders/<id>/`。

#### app
- 匯入視窗：生成的圖和照片一樣列出；不列進「不認得的機型」。
- 格狀和照片條：生成的圖右上角一個小標記（樣式實作時出小樣給 user 看）。
- 單張大圖的資訊欄：顯示 `ComfyUI` 和 prompt，只能看、不能改（能選取複製）。標題、說明照樣能改。

## 怎麼驗

### 單元 1
- Rust：
  - 測試用 HEIC 放進 repo（幾 KB；Mac 上用 `sips` 從帶 Apple EXIF 的 JPEG 產生，Windows CI 產生不了所以要提交）。測：認得 HEIC、id 和 Origin、尺寸、方向（含旋轉 90° 的那張）、拍攝時間、機型、鏡頭縮短、輸出 WebP 沒有 metadata、原圖 bytes 和修改時間不變、壞掉的 HEIC 回錯誤不當掉。
  - 同一組測試在 CI 的 macOS 和 Windows 都跑，鎖住兩個解碼器結果一致（顏色允許小差異，門檻實作時定）。
  - 鏡頭縮短：Apple 各種寫法（前鏡頭、單鏡頭、`f/1.78` 和 `f/2.2`）、非 Apple 不動。
- e2e `import`：原本「HEIC 顯示 ✗」改成 HEIC 匯入成功；另加 `.MOV` 顯示 ✗。
- 等 user：Mac 和 Windows 的真 app 各匯入一張自己 iPhone 拍的 HEIC（含直拍），看顏色和方向。

### 單元 2
- Rust：用程式產生帶 `prompt` 區塊的 PNG（不用真的 ComfyUI），涵蓋：
  - 一般 SD 寫法（`CheckpointLoaderSimple`→`CLIPTextEncode`→`KSampler`）。
  - Flux 寫法（`CLIPTextEncodeFlux` 或 `CLIPTextEncode`→`FluxGuidance`→`BasicGuider`→`SamplerCustomAdvanced`）。
  - prompt 從 `PrimitiveNode`／`StringConcatenate` 連進來。
  - 兩個 KSampler（hires fix）取第一個。
  - `ConditioningCombine` 接兩段。
  - 認不得的節點、沒有取樣節點、prompt 空白、`prompt` 不是合法 JSON → 拒絕並寫出原因。
  - 沒有 `prompt` 區塊的 PNG → 一般照片，記錄和現在一樣。
  - JSON 只多 `render`，沒有其他 ComfyUI 資料。
- 網站 `npm run check`：測試資料放一張生成的圖，確認 `/renders/`、`/renders/<id>/` 有它、`/photos/`、`/cameras/` 沒有，文章裡的連結指到 `/renders/`。
- e2e：匯入一張生成的圖 → 格狀有標記 → 單張顯示 prompt → 改標題 → 發布視窗列出；匯入一張讀不到 prompt 的圖 → ✗ 和節點名稱。
- 等 user：回家用自己 ComfyUI 生成的 2～3 張真的 PNG 匯入試，讀不到的把錯誤訊息貼回來補節點。
