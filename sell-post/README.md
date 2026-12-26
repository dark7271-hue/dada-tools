# 買賣文產生器（sell-post）

電腦零件徵／賣 PO 文產生器，一頁式、暖色系、零依賴。
依功能規格（欄位結構）原創重建，未複製第三方原始碼，不含任何草稿或聯絡資訊。

## 功能
- 出售／徵求模式，多項零件（名稱、價格、數量、狀況、保固、備註）
- 地區、交易方式、議價、PTT／Facebook 聯絡方式、其他說明
- 即時產生 PTT 版與 Facebook 版標題＋內文，一鍵複製
- 草稿存 localStorage（只存本機瀏覽器）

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
