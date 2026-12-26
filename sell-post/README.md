# 買賣文產生器（sell-post）

電腦零件徵／賣 PO 文產生器，一頁式、暖色系、零依賴。
依功能規格（欄位結構）原創重建，未複製第三方原始碼，不含任何草稿或聯絡資訊。

## 功能
- 出售／徵求模式，多項零件（名稱、價格、數量、狀況、保固、備註、商品連結、照片）
- 多草稿管理（命名、儲存、載入、複製、刪除）與共通欄位預設（記住後下次自動帶入）
- 地區、交易方式、議價、PTT／Facebook 聯絡方式、其他說明
- 即時產生 PTT 版與 Facebook 版標題＋內文，一鍵複製
- 草稿與共通欄位存 localStorage，並可同步到私人試算表（見下）
- 照片上傳 meee 圖床，直連自動填入產出文（見下）
- JSON 匯出／匯入備份（與雲端同步並存）

## 雲端同步（私人試算表）
- 後端：私人 Apps Script Web App（`backend/Code.gs` v2，已部署），資料存私人試算表
  `drafts`／`settings` 分頁；前端邏輯在 `sync.js`。
- 前端「雲端同步」卡：後端 `/exec` 網址**已預填**（網址不是秘密，把關靠登入碼），
  **登入碼由使用者填寫、只存本機 localStorage，程式碼不寫死**；共用裝置請勿儲存登入碼。
- 勾選啟用並儲存後：開啟頁面自動同步一次，也可按「立即同步」/「測試連線」。
  草稿存/複製即時推上、刪除即時刪雲端（離線或未啟用時記入待刪佇列，下次同步先刪），
  共通欄位變更後自動推上；合併以 `updatedAt` / `common_updated_at` 比新舊，較新者勝。
- 請求走 POST + `text/plain` 簡單請求避 CORS 預檢，登入碼只放 body、不進網址。
- 後端部署/更新步驟見 `backend/DEPLOY.md`。

## 照片：上傳 meee（經後端轉發）
- meee.com.tw 的 `/api/*` 對外部 Origin 回 403 且無 CORS 標頭（已驗證），瀏覽器無法直連，
  故經後端 `uploadPhoto`（驗登入碼後）轉發：取預簽名 URL → PUT R2 → 登記（`public:false`，
  不上貼文牆，但有連結者皆可看）。後端不保存照片、不回傳預簽名 URL。
- 前端：點選（多選）／拖放／Ctrl+V 貼上，逐張上傳；上傳前 canvas 重編碼**移除 EXIF**、
  長邊縮至 2560、重編碼後上限 8 MB（超限自動降品質/尺寸）；縮圖清單可複製直連、開 meee 頁面、
  上移／下移／移除，失敗可重試；也可手動貼上其他圖床直連。
- 警告文字常駐照片區：畫面個資自行確認、移除連結不刪圖床圖片。
- 照片上傳只需填登入碼（網址已預填），不強制啟用草稿同步。

## 備份 / 跨裝置搬移（JSON）
- **匯出 JSON**：下載 `sell-post-backup-YYYYMMDDHHmm.json`，含全部草稿 + 共通欄位。
- **匯入 JSON**：選檔讀入後二選一確認——
  - 合併：同 id 草稿取 `updatedAt` 較新者、新草稿加入、本機獨有保留；共通欄位本機已有值優先、只補空白。
  - 覆蓋：草稿與共通欄位整批換成檔案內容（會再確認一次，無法復原）。
  - 兩次都按取消＝放棄匯入，本機不變。格式不符的檔案會直接報錯、不動本機資料。
  - 已啟用雲端同步時，匯入後自動推上雲端（覆蓋模式並刪除雲端多餘草稿）。
- 匯出檔含聯絡方式與照片連結，請自行保管、勿公開張貼。
- 純邏輯在 `backup.js`（`buildExport` / `parseImport` / `applyImport`），有單元測試。

## 執行
```bash
python3 -m http.server 8000
# 開 http://127.0.0.1:8000/
```

## 測試
```bash
node test.mjs       # 產生器 + 照片 + JSON 備份 + sync.js 客戶端/合併 + index.html 靜態檢查
node mock-test.mjs  # Apps Script 後端 mock + sync.js 客戶端對 mock 後端整合（不連真實服務）
```

## 安全注意
- 登入碼只存在 Apps Script 的 `ACCESS_CODE` 屬性與各裝置 localStorage，不進 repo/文件/聊天。
- 後端 `/exec` 網址預填在 `sync.js`：知道網址但沒有登入碼拿不到資料；若在意可到
  Apps Script 換登入碼（各裝置前端同步改填）或停用部署。
- 試算表維持私人，不分享、不公開連結。

## 跨 AI 接手
1. 先讀 repo 根目錄 README.md、ARCHITECTURE.md、AGENTS.md（monorepo 版）
2. 本地修改、跑 `node test.mjs` 與 `node mock-test.mjs`、產出 diff
3. 使用者核准後才 commit/push，推送後讀回驗證
