# 做二休二排班表（跨 AI 測試目標）

一頁式排班程式，平台無關、零依賴。基準日 2026-12-25（連續上班兩天的第 1 天），
每 4 天循環：上班、上班、休假、休假。單日可標記加班／請假／調班（存 localStorage），
頁面上方顯示下一個上班日（今天之後；含加班、調班上班，不含請假、調班休假），
可匯出 .ics（只含整天「上班」，無提醒）。

## 檔案
- `index.html`：畫面（暖色系）
- `schedule.js`：核心邏輯（瀏覽器與測試共用）
- `test.mjs`：自動測試

## 執行與測試
```bash
python3 -m http.server 8000   # 開 http://127.0.0.1:8000
node test.mjs                 # 預期輸出 PASS ... assertions
```

## 其他 AI 接手流程
1. 先讀 repo 根目錄 `README.md`、`ARCHITECTURE.md`、`AGENTS.md`
2. 在本地 staging 修改，先跑 `node test.mjs` 全通過
3. 產出 diff 與檔案清單給使用者看
4. 使用者核准後才 commit/push（重要變更走 branch + PR）
5. 推送後從 GitHub 讀回逐檔 SHA-256 驗證
6. 禁止：敏感資料入 repo、未核准推送、覆蓋他人修改（HEAD 不一致先停止）
