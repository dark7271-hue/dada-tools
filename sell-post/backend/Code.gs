/**
 * 買賣文草稿資料庫 — Apps Script 後端（已部署；改版後需「管理部署作業 → 編輯 → 新版本」更新，/exec 網址不變）
 *
 * 資料表（私人試算表「買賣文草稿資料庫」）：
 *   drafts   分頁：id | name | updated_at | data_json
 *            data_json 為完整草稿 JSON（含 payload.items[].photos 照片連結）
 *   settings 分頁：key | value
 *            共通欄位存 key="common"（value 為 JSON 字串），
 *            另存 key="common_updated_at"（ISO 時間）供前端比對新舊。
 *
 * 安全：
 *   - 登入碼只讀 Script Properties 的 ACCESS_CODE，程式碼不寫死任何碼。
 *   - ACCESS_CODE 未設定時一律拒絕（fail closed）。
 *   - 試算表：優先讀 Script Properties 的 SPREADSHEET_ID；
 *     未設定時用綁定本專案的試算表（從試算表「擴充功能 > Apps Script」建立時）。
 *   - Web App 需部署為「執行身分：我／存取權：任何人」，
 *     實際把關靠 ACCESS_CODE；知道 /exec 網址但沒有登入碼拿不到資料。
 *
 * CORS：Apps Script 無法自訂回應標頭、也不支援 OPTIONS 預檢。
 * 前端必須用「簡單請求」：POST + Content-Type: text/plain（body 仍是 JSON 字串），
 * 避免觸發預檢；回應為 JSON（ContentService），瀏覽器可直接讀取。
 *
 * API（POST JSON body，皆需帶 code；doGet 僅供健康檢查與除錯）：
 *   {action:"ping"}                          -> {ok, version}
 *   {action:"listDrafts"}                    -> {ok, version, drafts:[草稿物件...]}
 *   {action:"saveDraft", draft:{...}}        -> {ok, version, id, updatedAt}
 *   {action:"deleteDraft", id}               -> {ok, version, id, deleted}
 *   {action:"getSettings"}                   -> {ok, version, settings:{common, common_updated_at}}
 *   {action:"saveSettings", settings:{common:{...}, common_updated_at:"ISO"}}
 *                                            -> {ok, version}
 *   {action:"uploadPhoto", content_type, data_base64, file_name?}
 *                                            -> {ok, version, directUrl, pageUrl, shortUrl}
 *      照片轉發 meee 圖床：meee /api/* 對外部 Origin 回 403 且無 CORS 標頭，
 *      瀏覽器無法直連，故經本後端（已驗登入碼）轉發：
 *      POST meee.com.tw/api/post_s3 {content_type} 取預簽名 URL+key
 *      -> PUT 圖片至 R2 預簽名 URL -> POST /api/post_upload
 *         {file_name:key, public:false, is_nsfw:false, hashtags:[], short_url}
 *      public:false = 不公開至 meee 貼文牆，但有連結者皆可看。
 *      前端上傳前已 canvas 重編碼移除 EXIF；本後端不保存照片、不回傳預簽名 URL。
 * 失敗一律 {ok:false, version, error:"..."}（HTTP 狀態 Apps Script 無法自訂）。
 */

var VERSION = "sell-post-sheets-v2";
var DRAFTS_SHEET = "drafts";
var SETTINGS_SHEET = "settings";
var DRAFTS_HEADER = ["id", "name", "updated_at", "data_json"];
var SETTINGS_HEADER = ["key", "value"];
var MAX_DATA_JSON_CHARS = 45000; // Sheets 單格上限 50000 字元，留安全邊際
var MAX_NAME_CHARS = 200;
var MAX_PHOTO_BASE64_CHARS = 12000000; // 約 9 MB 解碼後；前端重編碼上限 8 MB
var PHOTO_CONTENT_TYPES = {
  "image/jpeg": true, "image/png": true, "image/gif": true, "image/webp": true,
};

function doGet(e) {
  var params = (e && e.parameter) || {};
  // 健康檢查不需登入碼，但不回任何資料，只證明部署可達與版本。
  if (!params.action || params.action === "ping") {
    return jsonResponse({ ok: true, version: VERSION, service: "sell-post-sheets" });
  }
  // 除錯用唯讀動作；正式前端一律走 POST，避免登入碼出現在網址。
  return handleRequest({
    action: params.action,
    code: params.code,
    id: params.id,
  });
}

function doPost(e) {
  var body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || "{}");
  } catch (err) {
    return jsonResponse({ ok: false, version: VERSION, error: "invalid_json" });
  }
  return handleRequest(body);
}

function handleRequest(req) {
  try {
    if (!isAuthorized(req && req.code)) {
      return jsonResponse({ ok: false, version: VERSION, error: "unauthorized" });
    }
    switch (req.action) {
      case "ping":
        return jsonResponse({ ok: true, version: VERSION });
      case "listDrafts":
        return jsonResponse({ ok: true, version: VERSION, drafts: listDrafts() });
      case "saveDraft":
        return jsonResponse(withLock(function () { return saveDraft(req.draft); }));
      case "deleteDraft":
        return jsonResponse(withLock(function () { return deleteDraft(req.id); }));
      case "getSettings":
        return jsonResponse({ ok: true, version: VERSION, settings: getSettings() });
      case "saveSettings":
        return jsonResponse(withLock(function () { return saveSettings(req.settings); }));
      case "uploadPhoto":
        return jsonResponse(uploadPhoto(req));
      default:
        return jsonResponse({ ok: false, version: VERSION, error: "unknown_action" });
    }
  } catch (err) {
    return jsonResponse({
      ok: false,
      version: VERSION,
      error: String((err && err.message) || err || "server_error"),
    });
  }
}

function jsonResponse(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON
  );
}

// --- 驗證 -----------------------------------------------------------------

function isAuthorized(code) {
  var expected = PropertiesService.getScriptProperties().getProperty("ACCESS_CODE");
  if (!expected) return false; // 未設定登入碼：全部拒絕，不開放裸奔
  if (typeof code !== "string" || !code) return false;
  return constantTimeEqual(code, expected);
}

function constantTimeEqual(a, b) {
  var diff = a.length ^ b.length;
  var len = Math.max(a.length, b.length);
  for (var i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i % a.length) || 0) ^ (b.charCodeAt(i % b.length) || 0);
  }
  return diff === 0;
}

// --- 試算表存取 -------------------------------------------------------------

function getSpreadsheet() {
  var id = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (id) return SpreadsheetApp.openById(id);
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (!active) throw new Error("spreadsheet_not_configured");
  return active;
}

function getSheet(name, header) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) sheet = ss.insertSheet(name);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, header.length).setValues([header]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function withLock(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000); // 防多裝置同時寫入互相覆蓋
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

// --- drafts -----------------------------------------------------------------

function listDrafts() {
  var sheet = getSheet(DRAFTS_SHEET, DRAFTS_HEADER);
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];
  var rows = sheet.getRange(2, 1, lastRow - 1, DRAFTS_HEADER.length).getValues();
  var drafts = [];
  rows.forEach(function (row) {
    if (!row[0]) return;
    try {
      var draft = JSON.parse(String(row[3] || "{}"));
      draft.id = normalizeId(row[0]);
      draft.name = String(row[1] || draft.name || "");
      draft.updatedAt = toIso(row[2]) || draft.updatedAt || "";
      drafts.push(draft);
    } catch (err) {
      // 單列損壞不拖垮整批讀取；該列保留在表上供人工檢查。
    }
  });
  return drafts;
}

function saveDraft(draft) {
  if (!draft || draft.id == null || draft.id === "") throw new Error("draft_id_required");
  var id = String(draft.id);
  var name = String(draft.name || "").slice(0, MAX_NAME_CHARS);
  var updatedAt = toIso(draft.updatedAt) || new Date().toISOString();
  var stored = {};
  Object.keys(draft).forEach(function (k) { stored[k] = draft[k]; });
  stored.id = normalizeId(id);
  stored.name = name;
  stored.updatedAt = updatedAt;
  var dataJson = JSON.stringify(stored);
  if (dataJson.length > MAX_DATA_JSON_CHARS) throw new Error("draft_too_large");

  var sheet = getSheet(DRAFTS_SHEET, DRAFTS_HEADER);
  var rowIndex = findRowByKey(sheet, id);
  var values = [[id, name, updatedAt, dataJson]];
  if (rowIndex > 0) {
    sheet.getRange(rowIndex, 1, 1, DRAFTS_HEADER.length).setValues(values);
  } else {
    sheet.appendRow(values[0]);
  }
  return { ok: true, version: VERSION, id: stored.id, updatedAt: updatedAt };
}

function deleteDraft(id) {
  if (id == null || id === "") throw new Error("draft_id_required");
  var sheet = getSheet(DRAFTS_SHEET, DRAFTS_HEADER);
  var rowIndex = findRowByKey(sheet, String(id));
  if (rowIndex > 0) sheet.deleteRow(rowIndex);
  return { ok: true, version: VERSION, id: normalizeId(id), deleted: rowIndex > 0 };
}

// --- settings ---------------------------------------------------------------

function getSettings() {
  var sheet = getSheet(SETTINGS_SHEET, SETTINGS_HEADER);
  var lastRow = sheet.getLastRow();
  var settings = {};
  if (lastRow < 2) return settings;
  var rows = sheet.getRange(2, 1, lastRow - 1, SETTINGS_HEADER.length).getValues();
  rows.forEach(function (row) {
    var key = String(row[0] || "");
    if (!key) return;
    var raw = String(row[1] == null ? "" : row[1]);
    try {
      settings[key] = JSON.parse(raw);
    } catch (err) {
      settings[key] = raw;
    }
  });
  return settings;
}

function saveSettings(settings) {
  if (!settings || typeof settings !== "object") throw new Error("settings_required");
  var sheet = getSheet(SETTINGS_SHEET, SETTINGS_HEADER);
  Object.keys(settings).forEach(function (key) {
    if (!key || key.length > 100) return;
    var value = settings[key];
    var text = typeof value === "string" ? value : JSON.stringify(value);
    if (text.length > MAX_DATA_JSON_CHARS) throw new Error("settings_too_large");
    var rowIndex = findRowByKey(sheet, key);
    if (rowIndex > 0) {
      sheet.getRange(rowIndex, 1, 1, SETTINGS_HEADER.length).setValues([[key, text]]);
    } else {
      sheet.appendRow([key, text]);
    }
  });
  return { ok: true, version: VERSION };
}

// --- 小工具 -----------------------------------------------------------------

function findRowByKey(sheet, key) {
  var lastRow = sheet.getLastRow();
  if (lastRow < 2) return -1;
  var keys = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
  for (var i = 0; i < keys.length; i++) {
    if (String(keys[i][0]) === String(key)) return i + 2;
  }
  return -1;
}

function normalizeId(id) {
  var s = String(id);
  return /^\d+$/.test(s) ? Number(s) : s;
}

function toIso(value) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString();
  var d = new Date(value);
  return isNaN(d.getTime()) ? "" : d.toISOString();
}

// --- 照片上傳 meee（轉發） ---------------------------------------------------

function uploadPhoto(req) {
  var contentType = String((req && req.content_type) || "").toLowerCase();
  if (!PHOTO_CONTENT_TYPES[contentType]) throw new Error("unsupported_content_type");
  var base64 = String((req && req.data_base64) || "");
  if (!base64) throw new Error("photo_data_required");
  if (base64.length > MAX_PHOTO_BASE64_CHARS) throw new Error("photo_too_large");
  var bytes;
  try {
    bytes = Utilities.base64Decode(base64);
  } catch (err) {
    throw new Error("invalid_base64");
  }
  if (!bytes || !bytes.length) throw new Error("photo_data_required");

  var headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36",
    Referer: "https://meee.com.tw/",
  };
  // 1) 取預簽名上傳 URL 與 key（免登入；外部 Origin 會被擋，伺服器端無 Origin 可通）
  var s3 = meeeJson("https://meee.com.tw/api/post_s3", headers, { content_type: contentType });
  var putUrl = s3 && s3.url;
  var key = s3 && s3.key;
  if (!putUrl || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/.test(String(key || ""))) {
    throw new Error("meee_upload_failed");
  }
  // 2) PUT 圖片本體到 R2 預簽名 URL
  var put = UrlFetchApp.fetch(putUrl, {
    method: "put",
    contentType: contentType,
    payload: Utilities.newBlob(bytes, contentType),
    headers: headers,
    muteHttpExceptions: true,
  });
  if (put.getResponseCode() < 200 || put.getResponseCode() >= 300) {
    throw new Error("meee_upload_failed");
  }
  // 3) 登記貼文（public:false 不上貼文牆）；失敗時直連可能已存在，仍回報失敗讓前端重試/人工確認
  var shortUrl = String(key).split("/").pop().split(".")[0];
  var posted = meeeJson("https://meee.com.tw/api/post_upload", headers, {
    file_name: key,
    public: false,
    is_nsfw: false,
    hashtags: [],
    short_url: shortUrl,
  });
  if (!posted || posted.status_code !== 200) throw new Error("meee_upload_failed");
  return {
    ok: true,
    version: VERSION,
    directUrl: "https://i.meee.com.tw/" + key,
    pageUrl: "https://meee.com.tw/" + shortUrl,
    shortUrl: shortUrl,
  };
}

function meeeJson(url, headers, payload) {
  var res = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    headers: headers,
    muteHttpExceptions: true,
  });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) throw new Error("meee_upload_failed");
  try {
    return JSON.parse(res.getContentText() || "{}");
  } catch (err) {
    throw new Error("meee_upload_failed");
  }
}
