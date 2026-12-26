# 買賣文產生器（sell-post）

電腦零件徵／賣 PO 文產生器，一頁式、暖色系、零依賴。
依功能規格（欄位結構）原創重建，未複製第三方原始碼，不含任何草稿或聯絡資訊。

## 功能
- 出售／徵求模式，多項零件（名稱、價格、數量、狀況、保固、備註、商品連結、照片連結）
- 多草稿管理（命名、儲存、載入、複製、刪除）與共通欄位預設（記住後下次自動帶入）
- 地區、交易方式、議價、PTT／Facebook 聯絡方式、其他說明
- 即時產生 PTT 版與 Facebook 版標題＋內文，一鍵複製
- 草稿與共通欄位只存 localStorage（本機瀏覽器，不上傳伺服器）

## 備份 / 跨裝置搬移（JSON）
取代先前的私人試算表雲端同步（同步設定 UI 與 `sync.js` 已移除）：
- **匯出 JSON**：下載 `sell-post-backup-YYYYMMDDHHmm.json`，含全部草稿 + 共通欄位。
- **匯入 JSON**：選檔讀入後二選一確認——
  - 合併：同 id 草稿取 `updatedAt` 較新者、新草稿加入、本機獨有保留；共通欄位本機已有值優先、只補空白。
  - 覆蓋：草稿與共通欄位整批換成檔案內容（會再確認一次，無法復原）。
  - 兩次都按取消＝放棄匯入，本機不變。格式不符的檔案會直接報錯、不動本機資料。
- 匯出檔含聯絡方式與照片連結，請自行保管、勿公開張貼。
- 純邏輯在 `backup.js`（`buildExport` / `parseImport` / `applyImport`），有單元測試。

## 照片：貼直連 + 本機預覽（不上傳）
取捨說明：
- meee 圖床直連上傳**不可行（已驗證）**：meee.com.tw 的 `/api/*` 對外部 Origin 回 403 且無 CORS 標頭，純前端（GitHub Pages）瀏覽器無法直連。
- 先前作法是經私人 Apps Script 後端 `uploadPhoto` 轉發（需填後端 URL + 登入碼）。簡化後拿掉後端依賴與上傳按鈕，改為：**自行上傳 meee 或其他圖床 → 把照片直連貼回來**，直連自動填入產出文，縮圖清單可複製直連、開 meee 頁面、上移／下移／移除。
- 本機選照片（點選／拖放／Ctrl+V）只供**本機預覽**確認畫面：不上傳、不進產出文／草稿／匯出檔；貼上直連後才算數。
- 代價：多一步手動上傳，且本工具不再經手檔案、**不會移除 EXIF**——自行上傳前請確認畫面與定位等資訊；有直連者皆可看圖，移除連結不會刪除圖床上的圖片。

## 執行
```bash
python3 -m http.server 8000
# 開 http://127.0.0.1:8000/
```

## 測試
```bash
node test.mjs       # 產生器 + 照片純邏輯 + JSON 備份 + index.html 靜態檢查（無同步 UI/sync.js）
node mock-test.mjs  # 保留的 Apps Script 後端 mock（前端已不依賴）
```

## 保留未刪：試算表 / Apps Script 後端
私人試算表與 Apps Script 部署**不刪除**；`backend/Code.gs`、`backend/DEPLOY.md` 與後端 mock 測試保留在 repo，
只是前端不再連它。日後若要恢復同步／後端轉發上傳，可從 git 歷史取回 `sync.js` 與舊版 `index.html`。
注意：舊版 `sync.js` 曾預填後端 URL 並公開在 dada-tools，移除檔案不代表 URL 失效；
後端仍靠 `ACCESS_CODE` 把關，若在意可到 Apps Script 換登入碼或停用部署。

## 跨 AI 接手
1. 先讀 repo 根目錄 README.md、ARCHITECTURE.md、AGENTS.md（monorepo 版）
2. 本地修改、跑 `node test.mjs`、產出 diff
3. 使用者核准後才 commit/push，推送後讀回驗證
