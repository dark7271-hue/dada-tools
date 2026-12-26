# 買賣文產生器（sell-post）

電腦零件徵／賣 PO 文產生器，一頁式、暖色系、零依賴。
依功能規格（欄位結構）原創重建，未複製第三方原始碼，不含任何草稿或聯絡資訊。

## 功能
- 出售／徵求模式，多項零件（名稱、價格、數量、狀況、保固、備註、商品連結、照片連結）
- 多草稿管理（命名、儲存、載入、複製、刪除）與共通欄位預設（記住後下次自動帶入）
- 照片上傳 meee 圖床：點選／拖放／Ctrl+V 貼上、可多選；上傳前 canvas 重編碼移除 EXIF（最長邊 1920、JPEG 品質 0.85，GIF 保留動畫原檔），縮圖清單可複製直連、開 meee 頁面、上移／下移／移除，直連自動填入產出文；也可手動貼直連
  - meee 對外部 Origin 回 403 且無 CORS，瀏覽器無法直連；上傳經私人 Apps Script 後端 `uploadPhoto` 轉發（需先在雲端同步設定填後端 URL 與登入碼），`public:false` 不公開至 meee 貼文牆，但有連結者皆可看
- 地區、交易方式、議價、PTT／Facebook 聯絡方式、其他說明
- 即時產生 PTT 版與 Facebook 版標題＋內文，一鍵複製
- 草稿與預設存 localStorage（只存本機瀏覽器，不上傳）

## 執行
```bash
python3 -m http.server 8000
# 開 http://127.0.0.1:8000/
```

## 測試
```bash
node test.mjs
```

## 跨 AI 接手
1. 先讀 repo 根目錄 README.md、ARCHITECTURE.md、AGENTS.md
2. 本地修改、跑 `node test.mjs`、產出 diff
3. 使用者核准後才 commit/push，推送後讀回 SHA-256 驗證

## 雲端同步
私人試算表同步：`sync.js`（合併邏輯）+ `backend/Code.gs`（Apps Script 後端，已部署）。
後端 URL 已預填，使用者在同步設定填登入碼並啟用即可跨裝置同步；登入碼不寫入程式。
本機 localStorage 保留、同步失敗不遺失。部署步驟見 `backend/DEPLOY.md`。
測試：`node test.mjs && node mock-test.mjs`（含 photos.js 與後端 uploadPhoto mock）
