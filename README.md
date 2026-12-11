# 跨平台財產盤點管理系統 (Asset Inventory Management System)

支援手機（iOS Safari / Android Chrome）與電腦桌機使用的響應式財產盤點網頁系統，後端直接串接 **Google Sheets**（透過 Google Apps Script Web App API）與 **Google Drive** 儲存財產照片，零伺服器維護成本。

## 核心特色

- **雙模態條碼掃描**：
  - **裝置相機掃描**（基於 `html5-qrcode`）：提供「**僅掃描 QR Code**」與「**僅掃描一維條碼 (Code128 / Code39 / EAN)**」快速切換開關提升對焦準確率，並支援切換前後鏡頭與手電筒補光。
  - **外接實體掃描槍 (USB / 藍牙 HID)**：具備自動聚焦鎖定與「隱藏手機虛擬鍵盤 (`inputMode="none"`)」開關，掃入條碼並送出 `Enter` 即時盤點。
- **大樓 / 地點兩層式管理與代碼自動辨識（`場地管理`）**：
  - 將存放地點細分為「**存放大樓（大樓代碼 / 大樓名稱）**」與「**存放地點 / 教室（地點代碼 / 地點名稱）**」，管理員可於專屬「**場地管理**」頁籤新增、修改、刪除或一鍵匯入清冊中的地點。
  - **支援僅填代碼的資料自動歸類**：例如資料只填 `LE103`，只要建檔大樓代碼 `LE`（理工大樓），系統即會自動將 `LE103` 歸屬至 `[LE] 理工大樓`；亦支援掃描 `LOC:LE103` 或 `LOC:大樓/教室` 門牌條碼快速鎖定盤點地點。
  - 大樓與教室皆相符時自動標記「正常」並播放成功提示音與震動，無需逐筆按確認。
  - 自動偵測「大樓或教室不符（詢問標記位置變更或異常）」、「本次重複掃描提醒」與「查無財產編號（快速登記為未列帳異常項目）」。
  - 頂部即時顯示該教室盤點進度條，並可一鍵展開該教室尚未盤點到的遺漏清單。
- **Google Sheets + GAS 並發安全與動態欄位**：
  - 後端使用 `LockService.getScriptLock()` 保護多人同時盤點寫入不覆蓋。
  - `Assets` 工作表支援動態擴充欄位，無論從試算表或系統管理員介面新增自訂欄位，介面皆自動顯示與支援編輯。
- **照片拍照壓縮上傳 Google Drive**：
  - 前端 Canvas 自動壓縮照片後透過 GAS 上傳至指定 Google Drive 資料夾並自動回寫公開縮圖連結。
- **角色權限分級**：
  - `Admin`（管理員）：清冊增刪改、動態欄位管理、使用者權限管理、重設盤點週期、報表匯出。
  - `Scanner`（盤點人員）：盤點作業、清冊查詢、異常狀態回報與存證拍照。
- **一鍵匯出 Excel / CSV 報表**：
  - 使用 SheetJS (`xlsx`) 於前端直接產出 `.xlsx` 與含 UTF-8 BOM 的 `.csv`（確保 Windows Excel 不亂碼），支援「完整盤點紀錄表」、「異常與未盤點項目清單」與「最新財產清冊總表」。
- **完整離線作業與自動補同步（支援 PWA）**：
  - 內建 IndexedDB 本地離線資料庫與 Service Worker 應用快取（可加到手機主畫面使用）；即使在機房／地下室完全斷網，仍可繼續條碼掃描、網頁直接編輯、新增／刪除財產、場地設定與拍照存證，重新整理頁面也不會遺失。
  - 網路恢復連線後自動依時間順序補同步至 Google Sheets（含自動先上傳離線照片並回填 Drive 連結），並可點擊頂部「離線作業 / 暫存清單」檢視待傳佇列。

## 快速開始（本機端切換正式 / 測試模式 ＋ 跨裝置 HTTPS 連線）

```bash
npm install
npm run dev:live   # 本機啟動「正式模式」（連線正式 Google Sheets）
npm run dev:test   # 本機啟動「測試模式」（使用本機共用測試資料庫，手機區網掃碼亦可測）
```

- **Windows 一鍵選單**：可直接雙擊 [`start-server.bat`](./start-server.bat) 切換啟動模式或重設測試資料（`npm run test:reset`）。
- **永久切換預設模式**：使用 `npm run mode:live` / `npm run mode:test`（會更新 `.env` 的 `VITE_APP_MODE`），Web 端畫面**不會**顯示切換按鈕，確保盤點人員無法誤切環境。
- **跨網段 HTTPS 連線**：啟動後支援透過區網 IP（`https://<區網IP>:5173`）、Tailscale IP 或公開網站連線，不再受限於 `localhost`。若要透過 Cloudflare Tunnel 等反向代理，可使用 `npm run dev:http`。

詳細的 Google Sheets 初始化、Google Drive 照片資料夾綁定、區網 HTTPS 與 GitHub Pages / Vercel / Netlify 部署步驟，請參閱 [DEPLOYMENT_GUIDE.md](./DEPLOYMENT_GUIDE.md)。
