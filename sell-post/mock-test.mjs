// Mock 測試：保留的 Apps Script 後端（vm + 假 Sheets/Properties/Lock）。
// 前端已簡化為 localStorage + JSON 匯出匯入，不再依賴此後端；
// 試算表與 Apps Script 不刪，後端程式與本測試保留供日後需要時重用。
// 不連任何真實服務、不含真實草稿或聯絡資訊；登入碼為測試假值。
import assert from "node:assert";
import { readFileSync } from "node:fs";
import vm from "node:vm";
let n = 0;
const eq = (a, b, msg) => { assert.strictEqual(a, b, msg); n++; };
const ok = (v, msg) => { assert.ok(v, msg); n++; };

// ---------- 後端 mock ----------
function makeSheet(rows = []) {
  return {
    rows,
    getLastRow() { return this.rows.length; },
    getRange(r, c, nr, nc) {
      const sheet = this;
      return {
        getValues() {
          const out = [];
          for (let i = 0; i < nr; i++) {
            const row = [];
            for (let j = 0; j < nc; j++) row.push(sheet.rows[r - 1 + i]?.[c - 1 + j] ?? "");
            out.push(row);
          }
          return out;
        },
        setValues(values) {
          values.forEach((row, i) => {
            sheet.rows[r - 1 + i] = sheet.rows[r - 1 + i] ?? [];
            row.forEach((v, j) => { sheet.rows[r - 1 + i][c - 1 + j] = v; });
          });
        },
      };
    },
    appendRow(row) { this.rows.push([...row]); },
    deleteRow(r) { this.rows.splice(r - 1, 1); },
    setFrozenRows() {},
  };
}

function makeBackend(properties = {}) {
  const sheets = new Map([
    ["drafts", makeSheet([["id", "name", "updated_at", "data_json"]])],
    ["settings", makeSheet([["key", "value"]])],
  ]);
  const lockState = { acquired: 0, released: 0 };
  const spreadsheet = {
    getSheetByName: (name) => sheets.get(name) ?? null,
    insertSheet: (name) => { const s = makeSheet(); sheets.set(name, s); return s; },
  };
  const meeeCalls = [];
  const sandbox = {
    Utilities: {
      base64Decode: (b64) => [...Buffer.from(b64, "base64")],
      newBlob: (bytes, contentType) => ({ bytes, contentType }),
    },
    UrlFetchApp: {
      fetch(url, opts = {}) {
        meeeCalls.push({ url, opts });
        const reply = (code, text) => ({
          getResponseCode: () => code,
          getContentText: () => text,
        });
        if (url === "https://meee.com.tw/api/post_s3") {
          return reply(200, JSON.stringify({ url: "https://r2.example/presigned?sig=SECRET", key: "AbC123.jpg" }));
        }
        if (url.startsWith("https://r2.example/")) return reply(200, "");
        if (url === "https://meee.com.tw/api/post_upload") {
          return reply(200, JSON.stringify({ status_code: 200, status: "Success", data: null }));
        }
        return reply(404, "{}");
      },
    },
    SpreadsheetApp: {
      getActiveSpreadsheet: () => spreadsheet,
      openById: () => spreadsheet,
    },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: (k) => properties[k] ?? null }),
    },
    LockService: {
      getScriptLock: () => ({
        waitLock() { lockState.acquired++; },
        releaseLock() { lockState.released++; },
      }),
    },
    ContentService: {
      MimeType: { JSON: "JSON" },
      createTextOutput(text) {
        return { text, mime: null, setMimeType(m) { this.mime = m; return this; } };
      },
    },
    console,
  };
  vm.createContext(sandbox);
  vm.runInContext(readFileSync(new URL("./backend/Code.gs", import.meta.url), "utf8"), sandbox);
  const post = (body) =>
    JSON.parse(sandbox.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  const get = (parameter) => JSON.parse(sandbox.doGet({ parameter }).text);
  return { post, get, sheets, lockState, meeeCalls };
}

const MOCK = "mock-only";

// 未設定 ACCESS_CODE：fail closed
{
  const b = makeBackend({});
  eq(b.post({ action: "listDrafts", code: MOCK }).ok, false, "no ACCESS_CODE rejects");
  eq(b.post({ action: "listDrafts", code: MOCK }).error, "unauthorized", "fail closed error");
}

const backend = makeBackend({ ACCESS_CODE: MOCK });
// 健康檢查不洩資料；錯誤登入碼被拒
{
  const health = backend.get({});
  eq(health.ok, true, "health ok");
  ok(health.version, "version marker");
  eq("drafts" in health, false, "health has no data");
  eq(backend.post({ action: "listDrafts", code: "wrong" }).error, "unauthorized", "wrong code");
  eq(backend.post({ action: "nope", code: MOCK }).error, "unknown_action", "unknown action");
  eq(backend.post({ action: "ping", code: MOCK }).ok, true, "ping with code");
}

// drafts：save（含照片連結）-> list -> upsert 不重複 -> delete
const draft1 = {
  id: 1700000000000, name: "測試草稿", mode: "sell",
  payload: { mode: "sell", items: [{ name: "零件A", price: "100", photos: ["https://img.example/a.jpg"] }], common: {} },
  updatedAt: "2026-12-26T12:00:00.000Z",
};
{
  eq(backend.post({ action: "saveDraft", code: MOCK, draft: draft1 }).ok, true, "save draft");
  let list = backend.post({ action: "listDrafts", code: MOCK }).drafts;
  eq(list.length, 1, "list 1");
  eq(list[0].payload.items[0].photos[0], "https://img.example/a.jpg", "photo link roundtrip");
  eq(list[0].id, 1700000000000, "numeric id restored");
  backend.post({ action: "saveDraft", code: MOCK, draft: { ...draft1, name: "改名" } });
  list = backend.post({ action: "listDrafts", code: MOCK }).drafts;
  eq(list.length, 1, "upsert no duplicate");
  eq(list[0].name, "改名", "upsert updated");
  eq(backend.sheets.get("drafts").rows[1][3].includes("img.example"), true, "data_json holds photos");
  const del = backend.post({ action: "deleteDraft", code: MOCK, id: draft1.id });
  eq(del.deleted, true, "delete works");
  eq(backend.post({ action: "listDrafts", code: MOCK }).drafts.length, 0, "empty after delete");
  eq(backend.post({ action: "deleteDraft", code: MOCK, id: 999 }).deleted, false, "delete missing no-op");
  ok(backend.lockState.acquired >= 3, "LockService used for writes");
  eq(backend.lockState.acquired, backend.lockState.released, "lock always released");
  const big = { ...draft1, id: 1, payload: { items: [{ name: "x".repeat(46000) }] } };
  eq(backend.post({ action: "saveDraft", code: MOCK, draft: big }).error, "draft_too_large", "oversize rejected");
}

// settings：common 共通欄位 save/get/upsert
{
  const common = { region: "範例市", methods: ["面交"], negotiable: "", contactPtt: "", contactFb: "", other: "" };
  eq(backend.post({ action: "saveSettings", code: MOCK, settings: { common, common_updated_at: "2026-12-26T12:00:00.000Z" } }).ok, true, "save settings");
  let s = backend.post({ action: "getSettings", code: MOCK }).settings;
  eq(s.common.region, "範例市", "settings roundtrip");
  eq(s.common_updated_at, "2026-12-26T12:00:00.000Z", "settings timestamp");
  backend.post({ action: "saveSettings", code: MOCK, settings: { common: { ...common, region: "另一市" } } });
  s = backend.post({ action: "getSettings", code: MOCK }).settings;
  eq(s.common.region, "另一市", "settings upsert");
  eq(backend.sheets.get("settings").rows.length, 3, "settings rows header+2 keys");
}

// uploadPhoto：後端轉發 meee（post_s3 -> PUT R2 -> post_upload public:false），不洩預簽名 URL
{
  const b3 = makeBackend({ ACCESS_CODE: MOCK });
  const pngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");
  eq(b3.post({ action: "uploadPhoto", code: "wrong", content_type: "image/png", data_base64: pngB64 }).error,
    "unauthorized", "uploadPhoto requires code");
  eq(b3.post({ action: "uploadPhoto", code: MOCK, content_type: "image/svg+xml", data_base64: pngB64 }).error,
    "unsupported_content_type", "uploadPhoto rejects svg");
  eq(b3.post({ action: "uploadPhoto", code: MOCK, content_type: "image/png", data_base64: "" }).error,
    "photo_data_required", "uploadPhoto requires data");
  eq(b3.post({ action: "uploadPhoto", code: MOCK, content_type: "image/png", data_base64: "x".repeat(12000001) }).error,
    "photo_too_large", "uploadPhoto size cap");
  const up = b3.post({ action: "uploadPhoto", code: MOCK, content_type: "image/jpeg", data_base64: pngB64, file_name: "a.jpg" });
  eq(up.ok, true, "uploadPhoto ok");
  eq(up.directUrl, "https://i.meee.com.tw/AbC123.jpg", "uploadPhoto direct url");
  eq(up.pageUrl, "https://meee.com.tw/AbC123", "uploadPhoto page url");
  ok(!JSON.stringify(up).includes("presigned"), "presigned url not leaked");
  eq(b3.meeeCalls.length, 3, "meee three steps");
  eq(JSON.parse(b3.meeeCalls[0].opts.payload).content_type, "image/jpeg", "post_s3 content_type");
  eq(b3.meeeCalls[1].opts.method, "put", "R2 PUT");
  const posted = JSON.parse(b3.meeeCalls[2].opts.payload);
  eq(posted.public, false, "not public to wall");
  eq(posted.is_nsfw, false, "not nsfw");
  eq(posted.file_name, "AbC123.jpg", "post_upload file_name");
  eq(posted.short_url, "AbC123", "post_upload short_url");

}
console.log(`PASS mock-test total ${n} assertions (incl. uploadPhoto)`);

// sync.js 客戶端 <-> mock 後端整合：前端請求形狀與後端 API 對齊（不連真實服務）
import { createSyncClient, DEFAULT_BACKEND_URL } from "./sync.js";
{
  const b4 = makeBackend({ ACCESS_CODE: MOCK });
  const fetchImpl = async (url, opts) => {
    eq(url, DEFAULT_BACKEND_URL, "client posts to prefilled exec url");
    eq(opts.headers["Content-Type"].startsWith("text/plain"), true, "client simple request");
    const res = b4.post(JSON.parse(opts.body));
    return { text: async () => JSON.stringify(res) };
  };
  const client = createSyncClient({ url: DEFAULT_BACKEND_URL, code: MOCK, fetchImpl });
  eq((await client.ping()).version, "sell-post-sheets-v2", "integration ping v2");
  await client.saveDraft(draft1);
  eq((await client.listDrafts()).length, 1, "integration draft roundtrip");
  await client.saveSettings({ region: "範例市", methods: ["面交"] }, "2026-12-26T12:00:00.000Z");
  eq((await client.getSettings()).common.region, "範例市", "integration settings roundtrip");
  const pngB64 = Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString("base64");
  const up = await client.uploadPhoto({ contentType: "image/png", dataBase64: pngB64, fileName: "a.png" });
  eq(up.directUrl, "https://i.meee.com.tw/AbC123.jpg", "integration uploadPhoto via backend");
  eq((await client.deleteDraft(draft1.id)).deleted, true, "integration delete");
  const wrong = createSyncClient({ url: DEFAULT_BACKEND_URL, code: "wrong", fetchImpl });
  await assert.rejects(() => wrong.listDrafts(), /登入碼不正確/); n++;
}
console.log(`PASS mock-test integration, total ${n} assertions`);
