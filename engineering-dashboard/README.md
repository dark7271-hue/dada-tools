# 工程總控（純 HTML/JS 獨立版）

跨 AI 交接用的獨立版工程總控：單一資料夾、無伺服器、無外部相依、無 CDN，
任何 AI 或瀏覽器都能直接開啟、修改、測試。暖色系介面。

> 本版只含**虛構範例資料**（`example-*`），示範欄位結構而已，
> 不含任何真實專案名稱、帳號、路徑或狀態。正式資料請自行以 JSON 匯入，
> 不要把密碼、登入碼、金鑰寫進任何欄位或檔案。

## 檔案

| 檔案 | 用途 |
|---|---|
| `index.html` | 介面與互動（搜尋、篩選、編輯、匯入/匯出、localStorage） |
| `core.js` | 純函式核心邏輯（正規化、驗證、篩選、統計、序列化），瀏覽器與 Node 共用 |
| `test.mjs` | Node 自動測試（無外部相依） |
| `README.md` | 本文件 |

## 使用

1. 用瀏覽器直接開啟 `index.html`（`file://` 即可，不需伺服器）。
2. 搜尋框比對名稱／說明／標籤／路徑／id；三個下拉分別依**狀態**、
   **Git 化**、**備份**篩選，可組合使用。
3. 「新增專案」或卡片上的「編輯／刪除」修改資料，
   結果自動存入瀏覽器 `localStorage`
   （key：`engineering-dashboard-cross-ai-v1`），重開頁面仍在。
4. 「匯出 JSON」下載目前全部資料；「匯入 JSON」讀入檔案取代目前資料
   （匯入前會確認，格式錯誤會顯示原因且不覆寫）。
5. 「還原範例資料」回到內建虛構範例。

注意：localStorage 只存在該瀏覽器／裝置，不會同步或上傳；
換裝置請用匯出／匯入 JSON 搬移。

## 資料格式

匯出格式（匯入也接受純專案陣列）：

```json
{
  "version": 1,
  "exportedAt": "2026-01-01T00:00:00.000Z",
  "projects": [
    {
      "id": "example-alpha",
      "name": "範例專案 Alpha（排班工具）",
      "description": "示範用的排班頁面，欄位內容為虛構範例。",
      "status": "active",
      "git": "yes",
      "backup": "yes",
      "tags": ["範例", "工具"],
      "path": "apps/example-alpha",
      "updatedAt": "2026-01-01"
    }
  ]
}
```

欄位規則（由 `core.js` 的 `normalizeProject` / `validateDataset` 強制）：

- `id`：英文小寫、數字、連字號；留空由名稱或序號自動產生；不可重複。
- `name`：必填，留空補「未命名專案」。
- `status`：`active`（進行中）／`paused`（暫停）／`done`（已完成）／`archived`（已封存）。
- `git`、`backup`：`yes`（已完成）／`partial`（部分）／`no`（未完成）。
- 不合法的列舉值自動退回安全預設（`active` / `no` / `no`）。
- `tags`：字串陣列，匯入時也可給逗號分隔字串；自動去重、上限 12 個。
- `path`、`updatedAt`、`description`：純文字顯示，輸出時 HTML 跳脫。

## 測試

```sh
node test.mjs
```

涵蓋：範例資料完整性、搜尋、狀態/Git/備份單項與組合篩選、
正規化、資料驗證（重複 id、壞格式）、JSON 匯出/匯入 round-trip、
新增/取代/刪除、統計、HTML 跳脫、index.html 無外部資源。
全過時最後一行輸出 `PASS n tests`，失敗以非零 exit code 結束。

## 跨 AI 交接約定

- 改邏輯先改 `core.js` 並在 `test.mjs` 補測試，`node test.mjs` 全過才算完成。
- 改介面只動 `index.html`；不要引入 CDN、字型或任何外部 URL，
  以維持離線與 `file://` 可用。
- 範例資料保持虛構（`example-*`）；真實資料只經 JSON 匯入存在使用者本機，
  不寫回這四個檔案。
- 與正式 Space 版的差異：本版無伺服器同步、無排程刷新、無帳號權限，
  資料來源是 localStorage／JSON 檔案；功能面保留清單搜尋、
  狀態/Git 化/備份篩選、統計、編輯與匯入匯出。
