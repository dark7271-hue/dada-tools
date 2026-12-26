# 出去玩（行程規劃）（trip-planner）

行程規劃一頁式工具，暖色系、純 HTML/JS、零依賴。
依功能規格原創重建，未複製正式 Space 原始碼，不含任何私人行程（首次開啟空白，範例為虛構並明確標示）。

## 功能
- 新增／編輯／刪除行程：標題、日期、地點、備註、活動清單（一行一項）
- 活動勾選完成，顯示每筆進度（n/N、百分比）與總覽
- 行程依日期排序；編輯時保留同名活動的勾選狀態
- 匯出 JSON（下載備份）、匯入 JSON（覆寫前確認）
- 資料存 localStorage（key `trip-planner-v1`，只存本機瀏覽器，不上傳）

## 檔案
- `index.html` — 介面（暖色、手機可用、底部安全區）
- `core.js` — 純函式核心邏輯，瀏覽器與 Node 共用
- `test.mjs` — 自動測試
- `README.md` — 本文件

## 執行
```bash
python3 -m http.server 8000
# 開 http://127.0.0.1:8000/
```
也可直接以瀏覽器開啟 `index.html`（localStorage 依瀏覽器政策而定，建議用本機伺服器）。

## 測試
```bash
node test.mjs
```

## 跨 AI 接手
1. 先讀 repo 根目錄 README.md、ARCHITECTURE.md、AGENTS.md（若有）
2. 本地修改、跑 `node test.mjs`、產出 diff
3. 使用者核准後才 commit/push，推送後讀回 SHA-256 驗證
4. 不得把私人行程、登入碼、token 寫入程式碼或範例資料
