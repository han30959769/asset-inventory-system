# Google Sheets 與 Google Apps Script (GAS) 完整部署設定指南

本指南將帶您完成「跨平台財產盤點管理系統」的後端資料庫（Google Sheets）、照片雲端儲存空間（Google Drive）以及 RESTful Web App API（Google Apps Script）的完整初始化與部署，免除任何伺服器租金成本。

---

## 一、 資料庫工作表結構規劃

執行初始化函式 `setupSheets()` 後，試算表會自動建立以下 5 張工作表：

### 1. `Assets`（財產清冊主表）
儲存所有財產主檔與最新盤點狀態：

| 欄位名稱 | 說明 | 備註 |
| :--- | :--- | :--- |
| `財產編號` | Primary Key，與條碼 / QR Code 內容完全一致 | 系統自動設為純文字格式 `@`，避免前導零（如 `00105`）被移除 |
| `財產名稱` | 設備或財產品名 | 必填 |
| `存放大樓` | 第一層區域分類（可填代碼如 `LE` 或名稱如 `理工大樓`） | 留空時亦可由系統依教室代碼前綴（如 `LE103` → `LE`）自動歸類 |
| `存放教室` | 第二層空間位置（可填代碼如 `LE103` 或教室名稱） | 盤點與查詢第二層連動選單（僅顯示該大樓所屬地點） |
| `保管人` | 負責保管人員姓名 | 支援篩選 |
| `照片網址` | Google Drive 公開檢視縮圖連結 | 手機拍照上傳後自動寫入 |
| `盤點狀態` | `未盤點` / `正常` / `位置變更` / `異常` / `遺失` | 盤點時自動更新 |
| `最後盤點時間` | `yyyy-MM-dd HH:mm:ss` | 盤點時自動寫入 |
| `最後盤點人` | 登入操作者姓名 | 自動記錄登入者 |
| `備註` | 設備位置補充或異常描述 | 選填 |
| *(自訂欄位...)* | 如 `設備序號`、`採購年份`、`金額` 等 | **支援動態擴充**：可直接在 Google Sheets 右側新增欄標題，或從系統管理員介面的「欄位管理」新增 |

### 2. `Inventory_Logs`（盤點歷史紀錄表）
每次盤點動作皆會附加一筆流水紀錄供稽核與匯出：
- `紀錄ID`、`盤點時間`、`財產編號`、`財產名稱`、`原存放大樓`、`原存放教室`、`盤點時大樓`、`盤點時教室`、`盤點狀態`、`異常說明`、`盤點人員`、`照片網址`

> **舊表升級提示：** 若您先前已建立舊版僅有單一「存放地點」欄位的試算表，更新 `gas/Code.gs` 後重新執行一次 `setupSheets()`，系統會自動將「存放地點」拆分為「存放大樓」與「存放教室」，並補建 `Buildings` 與 `Locations` 工作表。

### 3. `Users`（使用者與權限表）
管理登入帳號、PIN 碼與角色權限：
- `帳號`、`密碼`、`姓名`、`角色`（`Admin` 或 `Scanner`）、`啟用狀態`（`啟用` 或 `停用`）、`建立時間`

### 4. `Buildings`（存放大樓代碼與名稱對照表）
可由管理員於網頁端「**場地管理**」頁籤直接新增、編輯、刪除：
- `大樓代碼`（例如 `LE`）、`大樓名稱`（例如 `理工大樓`）、`備註`
- **前綴自動歸類：** 當清冊資料只有代碼（例如 `LE103`）且未填大樓時，系統會比對 `Buildings` 的 `大樓代碼` 前綴（如 `LE`），自動顯示為 `[LE] 理工大樓`。

### 5. `Locations`（存放地點 / 教室對照表）
可由管理員於網頁端「**場地管理**」頁籤直接新增、編輯、刪除，或一鍵匯入清冊中的既有地點：
- `地點代碼`（例如 `LE103`）、`大樓代碼`（例如 `LE`）、`地點名稱`（例如 `103普通教室`）、`備註`

---

## 二、 Google Drive 照片資料夾設定（可選）

系統支援在盤點回報異常或管理員編輯財產時，直接使用手機相機拍照並自動壓縮上傳至 Google Drive。

- **方式 A（最省事，推薦）：** 保持 `gas/Code.gs` 中的 `DRIVE_FOLDER_ID = ''` 不變。首次執行 `setupSheets()` 或上傳照片時，GAS 會自動在您的 Google Drive 根目錄建立一個名為 **`財產盤點系統_照片庫`** 的資料夾並記憶其 ID。
- **方式 B（指定現有資料夾）：**
  1. 在 Google Drive 建立或開啟您要存放財產照片的資料夾。
  2. 複製瀏覽器網址列最後一段資料夾 ID（例如網址 `https://drive.google.com/drive/folders/1AbCDefGhIjKlMnOpQr` 中的 `1AbCDefGhIjKlMnOpQr`）。
  3. 貼入 `gas/Code.gs` 上方的常數：`const DRIVE_FOLDER_ID = '1AbCDefGhIjKlMnOpQr';`。

> **重要提醒：** 上傳的照片會由 GAS 自動設定為「知道連結的任何人均可檢視 (`ANYONE_WITH_LINK / VIEW`)」，因此網頁端不需要登入 Google 帳號也能正常載入縮圖。

---

## 三、 Google Apps Script 建立與 `setupSheets()` 初始化

1. 開啟 Google Drive，建立一份全新的 **Google 試算表**（例如命名為 `財產盤點管理系統資料庫`）。
2. 點選上方選單：**擴充功能** → **Apps Script**。
3. 將編輯器內預設的 `Code.gs` 內容全部清除，完整複製貼上本專案 [`gas/Code.gs`](./gas/Code.gs) 的所有程式碼，並按 `Ctrl + S`（Mac 為 `Cmd + S`）儲存專案。
4. 在上方工具列的函式下拉選單中，選擇 **`setupSheets`**，然後點選 **「執行」**。
5. **首次執行權限授權步驟：**
   - 會跳出「需要授權」視窗 → 點選 **「審查權限」**。
   - 選擇您的 Google 帳號。
   - 若出現「Google 尚未驗證這個應用程式」警告畫面，請點選左下角的 **「進階」** → 點選 **「前往『未命名專案』（不安全）」** → 點選 **「允許」**（允許腳本讀寫您的試算表與 Google Drive 照片資料夾）。
6. 執行完成後回到試算表，您會看到系統已自動建立好 **`Assets`**、**`Inventory_Logs`**、**`Users`** 三張工作表，並自動建好 6 筆示範財產與 2 組預設帳號：
   - **管理員 (Admin)**：帳號 `admin` / 密碼 `1234`
   - **盤點人員 (Scanner)**：帳號 `scanner` / 密碼 `0000`
   - *(正式啟用前請登入管理員後台修改預設密碼或直接於 `Users` 工作表更改)*

---

## 四、 部署為 GAS Web App RESTful API

1. 回到 Apps Script 編輯器，點選右上角 **「部署」** → **「新增部署作業」**。
2. 點選左側齒輪圖示（選取類型）→ 勾選 **「網頁應用程式」(Web App)**。
3. 設定以下關鍵選項：
   - **說明**：例如 `Asset Inventory API v1`
   - **執行身分 (Execute as)**：選擇 **`我 (Me)`**（必須選「我」，才能由您的帳號權限統一讀寫試算表與 Drive 照片）
   - **誰可以存取 (Who has access)**：選擇 **`所有人 (Anyone)`**
     > 註：選擇「所有人」是為了讓手機與電腦瀏覽器能直接呼叫 API 進行跨裝置存取，系統實際的身分驗證與管理員／盤點員權限控制已由 `Users` 工作表與 HMAC-SHA256 Token 機制嚴密把關。
4. 點選 **「部署」**，複製畫面產生的 **網頁應用程式網址**（格式為 `https://script.google.com/macros/s/AKfycb.../exec`）。

> **日後更新提醒：** 若您未來有修改 `Code.gs` 程式碼，請務必點選 **「部署」→「管理部署作業」→ 點擊右上角鉛筆圖示編輯 →「版本」下拉選擇「建立新版本」→「部署」**，新修改的程式碼才會生效！

---

## 五、 前端網頁設定、本機測試與免費線上部署

### 1. 本機啟動與「正式 / 測試模式」切換（Web 端不可切換，統一由本機端控制）

為避免盤點人員在網頁上誤切正式與測試環境，**Web 端介面不提供切換開關**，請於**伺服器本機端**透過以下任一方式切換：

- **方式 1 — Windows 互動啟動選單（最簡單）：**
  直接雙擊專案根目錄的 [`start-server.bat`](./start-server.bat)，即可在選單選擇啟動「正式模式」或「測試模式」，或重設本機測試資料庫。
- **方式 2 — 指令直接指定模式啟動：**
  ```bash
  npm run dev:live    # 啟動「正式模式」（連線正式 Google Sheets）
  npm run dev:test    # 啟動「測試模式」（連線本機共用測試資料庫 .local-test-db.json，手機區網掃碼也可共用同一份測試資料）
  npm run test:reset  # 清空重設本機測試資料庫為預設 16 筆範本
  ```
- **方式 3 — 切換 `.env` 預設模式：**
  ```bash
  npm run mode:live   # 將 .env 的 VITE_APP_MODE 設為 live
  npm run mode:test   # 將 .env 的 VITE_APP_MODE 設為 test
  npm run mode:status # 查看目前 .env 模式與綁定網址
  ```
  設定後執行 `npm run dev` 即會依照 `.env` 的 `VITE_APP_MODE` 啟動；測試模式下預設帳號為 `admin / 1234` 與 `scanner / 0000`。

### 2. 預先綁定並鎖定正式 / 測試 API 網址
若要讓所有同仁開啟網頁就能直接登入，不需在瀏覽器端設定或切換 API 網址，請複製 `.env.example` 為 `.env` 並填入：
```env
VITE_APP_MODE=live
VITE_GAS_API_URL=https://script.google.com/macros/s/您的正式部署ID/exec
# 選填：若測試模式也要連到獨立的測試用 Google Sheet，可填於下方；留空則自動使用本機測試資料庫
VITE_TEST_GAS_API_URL=
```
設定 `VITE_GAS_API_URL` 後，正式模式登入頁會自動隱藏後端網址設定面板，全站統一鎖定連線至您的正式 Google Sheets。

再執行建置：
```bash
npm run build
```
建置完成的靜態檔案位於 `dist/` 資料夾。

### 3. 跨裝置連線與部署方式（不再受限於 localhost）

> **重要瀏覽器限制：** iOS Safari 與 Android Chrome 規定 **必須在 `https://` 加密網址（或本機 `localhost`）** 下才能開啟裝置相機進行條碼掃描。本專案已內建多網段 HTTPS 支援與公網部署設定：

#### 方式 A：區網 Wi-Fi / Tailscale HTTPS 直連
1. 執行 `npm run dev`（或建置後執行 `npm run preview`），Vite 會自動綁定 `0.0.0.0` 全網卡並以本機自簽 HTTPS 憑證（含區網 IP 與 Tailscale IP 之 SAN 憑證）啟動，終端機將印出可連線的 `https://<區網IP>:5173/` 與 Tailscale 位址。
2. 其他裝置開啟該 HTTPS 網址時，首次會出現「連線非私人／安全性警告」，點選 **「進階」→「繼續前往網站」** 信任一次，即可正常啟動裝置相機掃描條碼。
3. 若同區網其他裝置無法連入，請確認 **Windows 防火牆** 已允許 Node.js 存取私人／公用網路。

#### 方式 B：4G/5G 外網臨時穿透（如 Cloudflare Quick Tunnel）
若需讓外部網路手機免設定憑證直接以正式 `https://` 連線至本機：
1. 啟動純 HTTP 模式：`npm run dev:http`（或 `npm run preview:http`）。
2. 使用 Tunnel 工具轉發埠號（例如 `cloudflared tunnel --url http://localhost:5173`），即可取得公開的 `https://*.trycloudflare.com` 網址（`vite.config.ts` 已設定 `allowedHosts: true` 允許所有穿透網域）。

#### 方式 C：24 小時免開機免費公網部署（推薦正式上線使用）
專案已預先附上各平台部署設定檔：
- **GitHub Pages**：已內建 [`.github/workflows/deploy-pages.yml`](./.github/workflows/deploy-pages.yml)，推送至 `main` 分支並於 GitHub Repo `Settings → Pages` 選 `GitHub Actions` 即自動發布（可於 Repository Variables 設定 `VITE_GAS_API_URL`）。
- **Vercel / Netlify / Cloudflare Pages**：專案根目錄已提供 `vercel.json` 與 `netlify.toml`（建置指令 `npm run build`、輸出目錄 `dist`），匯入儲存庫或直接拖曳 `dist/` 上傳即可獲得免費 `https://` 網址。

---

## 六、 外接實體條碼掃描槍 (USB / 藍牙 HID) 使用建議

1. 將藍牙或 USB 條碼槍配對／連接至手機、平板或筆電（設定為標準 **HID 鍵盤模擬模式**）。
2. 確認掃描槍設定為 **掃描後自動送出結尾換行符號 (`Enter` / `CR`)**（多數掃描槍出廠預設即為此設定）。
3. 進入系統「條碼盤點」頁 → 切換至 **「掃描槍 / 條碼輸入」**：
   - 建議開啟 **「自動聚焦：開啟」**，系統會將輸入焦點鎖定在條碼框。
   - 在手機或平板上建議保持 **「手機虛擬鍵盤：隱藏 (HID專用)」**，可避免每次聚焦時螢幕下方彈出虛擬鍵盤遮住已掃描清單。
4. 可預先印製各教室的門牌條碼（內容格式：`LOC:大樓名稱/教室名稱`，例如 `LOC:教學B棟/201階梯教室`），盤點員走進教室時先掃一下門牌條碼，系統就會自動鎖定該大樓與教室並切換進度條！
