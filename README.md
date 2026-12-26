# 達達工具箱（dada-tools）

免費、免註冊的小工具，資料只存在使用者自己的瀏覽器（localStorage），不上傳伺服器。

## 工具

- **做二休二排班表**（`shift-schedule/`）：設定基準日自動排班，可標加班／請假／調班，
  顯示下一個上班日，可匯出 .ics 行事曆。第一次使用請先改成自己的基準日。
- **電腦零件買賣文產生器**（`sell-post/`）：填零件、價格、狀況與交易方式，
  一次產生 PTT 版與 Facebook 版標題＋內文，一鍵複製。

## 部署

GitHub Pages：Settings → Pages → Branch 選 `main` / root。
首頁 `index.html` 連到兩個工具子目錄。

## 測試

```bash
node shift-schedule/test.mjs
node sell-post/test.mjs
```
