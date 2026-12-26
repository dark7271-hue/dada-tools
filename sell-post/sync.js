// 買賣文草稿試算表同步 + 照片上傳轉發：前端客戶端（純邏輯 + 可注入 fetch，方便測試）。
// 後端：私人 Apps Script Web App（backend/Code.gs v2），資料存私人試算表。
// - 後端 /exec 網址預填（網址本身不是秘密，實際把關靠登入碼）；
// - 登入碼由使用者在前端填寫，只存本機 localStorage，程式碼不寫死任何碼；
// - 請求用 POST + Content-Type: text/plain（簡單請求），避免 CORS 預檢
//   （Apps Script 無法自訂回應標頭、不支援 OPTIONS）；登入碼只放 body，不進網址。
import { normalizeDefaults } from "./generator.js";

export const DEFAULT_BACKEND_URL =
  "https://script.google.com/macros/s/AKfycbzQuD-F6v0dLJwLGTWw60fZQL2OYlmwK4OuVtE3umLr835ccoBqjVM2Z3vY9pgdbJIxyQ/exec";
export const SYNC_SETTINGS_KEY = "sell-post-sync-settings";
export const PENDING_DELETES_KEY = "sell-post-sync-pending-deletes";
export const DEFAULTS_UPDATED_KEY = "sell-post-defaults-updated-at";

export function normalizeSyncSettings(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    enabled: s.enabled === true,
    url: String(s.url ?? "").trim() || DEFAULT_BACKEND_URL,
    code: String(s.code ?? "").trim(),
  };
}

export function isValidBackendUrl(url) {
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(String(url ?? "").trim());
}

// 草稿同步需要：啟用 + 網址 + 登入碼。照片上傳只需要網址 + 登入碼（不強制啟用草稿同步）。
export function isSyncReady(settings) {
  const s = normalizeSyncSettings(settings);
  return s.enabled && !!s.code && isValidBackendUrl(s.url);
}
export function isUploadReady(settings) {
  const s = normalizeSyncSettings(settings);
  return !!s.code && isValidBackendUrl(s.url);
}

export function loadSyncSettings(storage) {
  try {
    return normalizeSyncSettings(JSON.parse(storage.getItem(SYNC_SETTINGS_KEY)));
  } catch {
    return normalizeSyncSettings(null);
  }
}
export function saveSyncSettings(storage, settings) {
  const s = normalizeSyncSettings(settings);
  storage.setItem(SYNC_SETTINGS_KEY, JSON.stringify(s));
  return s;
}

const ERROR_MESSAGES = {
  unauthorized: "登入碼不正確（或後端尚未設定登入碼），請檢查雲端同步設定。",
  unknown_action: "後端尚未更新（缺少此功能），請確認 Apps Script 已部署新版 v2。",
  draft_too_large: "草稿內容太大，超過試算表單格上限，請減少照片連結或文字後再存。",
  settings_too_large: "共通欄位內容太大，無法同步。",
  photo_too_large: "照片檔案太大，無法上傳，請換較小的照片。",
  unsupported_content_type: "不支援此照片格式，請改用 JPG / PNG / WebP / GIF。",
  meee_upload_failed: "meee 圖床上傳失敗，請稍後再試。",
};

export function syncErrorMessage(code) {
  return ERROR_MESSAGES[code] || `同步失敗（${code || "未知錯誤"}）`;
}

// 建立後端客戶端。fetchImpl 可注入（測試用 mock）；預設用瀏覽器 fetch。
export function createSyncClient({ url, code, fetchImpl } = {}) {
  const settings = normalizeSyncSettings({ url, code });
  const doFetch = fetchImpl || ((...args) => fetch(...args));

  async function call(action, extra = {}) {
    if (!settings.code) throw new Error("尚未填登入碼，請先在雲端同步設定填寫。");
    let res;
    try {
      res = await doFetch(settings.url, {
        method: "POST",
        // 簡單請求避免 CORS 預檢；body 仍是 JSON 字串，登入碼不進網址。
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action, code: settings.code, ...extra }),
        redirect: "follow",
      });
    } catch {
      throw new Error("連不上後端，請檢查網路與後端網址。");
    }
    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new Error("後端回應不是 JSON，多半是網址貼錯（應為 /exec）或部署存取權未設「任何人」。");
    }
    if (!data || data.ok !== true) {
      const err = new Error(syncErrorMessage(data?.error));
      err.code = data?.error || "server_error";
      throw err;
    }
    return data;
  }

  return {
    ping: () => call("ping"),
    listDrafts: async () => (await call("listDrafts")).drafts ?? [],
    saveDraft: (draft) => call("saveDraft", { draft }),
    deleteDraft: (id) => call("deleteDraft", { id }),
    getSettings: async () => (await call("getSettings")).settings ?? {},
    saveSettings: (common, commonUpdatedAt) =>
      call("saveSettings", { settings: { common, common_updated_at: commonUpdatedAt } }),
    // 照片經後端轉發 meee（瀏覽器直連 meee /api/* 會被 403 + 無 CORS 擋下）。
    // dataBase64 為前端 canvas 重編碼（已移除 EXIF）後的圖片。
    uploadPhoto: ({ contentType, dataBase64, fileName }) =>
      call("uploadPhoto", { content_type: contentType, data_base64: dataBase64, file_name: fileName || "" }),
  };
}

// 草稿合併：同 id 取 updatedAt 較新者；本機獨有/較新者列入 toPush 待推上雲端。
// 刪除靠前端即時呼叫 deleteDraft + 待刪佇列（無墓碑紀錄），不在此處理。
export function mergeDrafts(localDrafts, remoteDrafts) {
  const local = Array.isArray(localDrafts) ? localDrafts : [];
  const remote = Array.isArray(remoteDrafts) ? remoteDrafts : [];
  const byId = new Map();
  for (const d of local) byId.set(String(d.id), { draft: d, source: "local" });
  let pulled = 0;
  for (const d of remote) {
    const key = String(d.id);
    const cur = byId.get(key);
    if (!cur) {
      byId.set(key, { draft: d, source: "remote" });
      pulled++;
    } else if (String(d.updatedAt ?? "") > String(cur.draft.updatedAt ?? "")) {
      byId.set(key, { draft: d, source: "remote" });
      pulled++;
    }
  }
  const remoteById = new Map(remote.map((d) => [String(d.id), d]));
  const toPush = local.filter((d) => {
    const r = remoteById.get(String(d.id));
    return !r || String(d.updatedAt ?? "") > String(r.updatedAt ?? "");
  });
  return { drafts: [...byId.values()].map((e) => e.draft), toPush, pulled };
}

// 共通欄位合併：以 common_updated_at 比新舊；回傳要採用的 common 與下一步動作。
// action: "pull"（用雲端版）/ "push"（推本機版上雲端）/ "none"（已一致）。
export function mergeCommon(localCommon, localUpdatedAt, remoteSettings) {
  const local = normalizeDefaults(localCommon ?? {});
  const remote = remoteSettings?.common;
  const remoteUpdatedAt = String(remoteSettings?.common_updated_at ?? "");
  if (!remote || typeof remote !== "object") {
    return { common: local, updatedAt: String(localUpdatedAt ?? ""), action: "push" };
  }
  if (remoteUpdatedAt > String(localUpdatedAt ?? "")) {
    return { common: normalizeDefaults(remote), updatedAt: remoteUpdatedAt, action: "pull" };
  }
  if (String(localUpdatedAt ?? "") > remoteUpdatedAt) {
    return { common: local, updatedAt: String(localUpdatedAt), action: "push" };
  }
  return { common: local, updatedAt: String(localUpdatedAt ?? ""), action: "none" };
}

// 待刪佇列：離線/同步未啟用時刪的草稿先記下，下次同步先推刪除，避免被雲端版拉回來。
export function loadPendingDeletes(storage) {
  try {
    const list = JSON.parse(storage.getItem(PENDING_DELETES_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
export function queuePendingDelete(storage, id) {
  const list = loadPendingDeletes(storage);
  if (!list.some((x) => String(x) === String(id))) list.push(id);
  storage.setItem(PENDING_DELETES_KEY, JSON.stringify(list));
  return list;
}
export function clearPendingDeletes(storage, doneIds) {
  const done = new Set((doneIds ?? []).map(String));
  const list = loadPendingDeletes(storage).filter((id) => !done.has(String(id)));
  storage.setItem(PENDING_DELETES_KEY, JSON.stringify(list));
  return list;
}
