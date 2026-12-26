// 買賣文雲端同步（staging）：Apps Script 後端 client + 本機/雲端合併邏輯。
// 原則：本機 localStorage 永遠先存、永遠保留；同步失敗只回報錯誤，不清本機資料。
// 登入碼只存在使用者瀏覽器的 localStorage，不寫進程式碼；後端 URL 預填部署網址（無登入碼無法存取資料）。
export const DEFAULT_BACKEND_URL = "https://script.google.com/macros/s/AKfycbzQuD-F6v0dLJwLGTWw60fZQL2OYlmwK4OuVtE3umLr835ccoBqjVM2Z3vY9pgdbJIxyQ/exec";

export const SYNC_CONFIG_KEY = "sell-post-sync-v1";
export const TOMBSTONES_KEY = "sell-post-sync-tombstones-v1";
export const DEFAULTS_UPDATED_KEY = "sell-post-defaults-updated-at";

export function loadSyncConfig(storage) {
  try {
    const raw = JSON.parse(storage.getItem(SYNC_CONFIG_KEY)) ?? {};
    return {
      enabled: raw.enabled === true,
      url: typeof raw.url === "string" && raw.url ? raw.url : DEFAULT_BACKEND_URL,
      code: typeof raw.code === "string" ? raw.code : "",
    };
  } catch {
    return { enabled: false, url: DEFAULT_BACKEND_URL, code: "" };
  }
}

export function saveSyncConfig(storage, config) {
  const clean = {
    enabled: config?.enabled === true,
    url: String(config?.url ?? "").trim(),
    code: String(config?.code ?? ""),
  };
  storage.setItem(SYNC_CONFIG_KEY, JSON.stringify(clean));
  return clean;
}

export function validateBackendUrl(url) {
  const value = String(url ?? "").trim();
  if (!value) return { ok: false, error: "尚未填後端 URL" };
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return { ok: false, error: "後端 URL 格式不正確" };
  }
  if (parsed.protocol !== "https:") return { ok: false, error: "後端 URL 必須是 https" };
  if (parsed.hostname !== "script.google.com" || !parsed.pathname.endsWith("/exec")) {
    return { ok: false, error: "後端 URL 應為 Apps Script Web App 的 /exec 網址" };
  }
  return { ok: true, url: value };
}

export function normalizeId(id) {
  const s = String(id);
  return /^\d+$/.test(s) ? Number(s) : s;
}

const timeOf = (draft) => {
  const t = Date.parse(draft?.updatedAt ?? "");
  return Number.isFinite(t) ? t : 0;
};

// 合併本機與雲端草稿：同 id 取 updatedAt 較新者；單邊存在的保留。
// tombstones：本機已刪除紀錄 [{id, deletedAt}]，比雲端版本新時壓制復活並要求雲端刪除。
// 回傳 { merged, toPush, toDelete, tombstones（清理後） }，不修改輸入。
export function mergeDrafts(localDrafts, remoteDrafts, tombstones = []) {
  const local = new Map((localDrafts ?? []).map((d) => [String(d.id), d]));
  const remote = new Map((remoteDrafts ?? []).map((d) => [String(d.id), d]));
  const stones = new Map((tombstones ?? []).map((t) => [String(t.id), t]));
  const merged = [];
  const toPush = [];
  const toDelete = [];
  const keptStones = [];

  const ids = new Set([...local.keys(), ...remote.keys()]);
  for (const id of ids) {
    const l = local.get(id);
    const r = remote.get(id);
    const stone = stones.get(id);
    if (!l && r && stone) {
      if (Date.parse(stone.deletedAt) >= timeOf(r)) {
        toDelete.push(normalizeId(id));
        keptStones.push(stone);
        continue;
      }
      // 雲端在刪除後又被更新：視為復活，清掉墓碑。
    }
    if (l && r) {
      if (timeOf(l) >= timeOf(r)) {
        merged.push(l);
        if (timeOf(l) > timeOf(r)) toPush.push(l);
      } else {
        merged.push(r);
      }
    } else if (l) {
      merged.push(l);
      toPush.push(l);
    } else if (r) {
      merged.push(r);
    }
  }
  // 雲端與本機都沒有的墓碑可清掉；仍壓制中的保留到雲端刪除確認。
  for (const [id, stone] of stones) {
    if (!remote.has(id) && !local.has(id)) continue;
    if (toDelete.some((d) => String(d) === id) && !keptStones.includes(stone)) {
      keptStones.push(stone);
    }
  }
  merged.sort((a, b) => timeOf(b) - timeOf(a));
  return { merged, toPush, toDelete, tombstones: keptStones };
}

export function addTombstone(tombstones, id, now = new Date()) {
  const list = (tombstones ?? []).filter((t) => String(t.id) !== String(id));
  list.push({ id: normalizeId(id), deletedAt: now.toISOString() });
  return list;
}

// 共通欄位新舊比對：回傳 "push" | "pull" | "same"
export function settingsDirection(localUpdatedAt, remoteUpdatedAt, hasLocal, hasRemote) {
  if (hasLocal && !hasRemote) return "push";
  if (!hasLocal && hasRemote) return "pull";
  if (!hasLocal && !hasRemote) return "same";
  const l = Date.parse(localUpdatedAt ?? "") || 0;
  const r = Date.parse(remoteUpdatedAt ?? "") || 0;
  if (l > r) return "push";
  if (r > l) return "pull";
  return "same";
}

// Apps Script client。用 text/plain 簡單請求避免 CORS 預檢（後端無法處理 OPTIONS）。
export function createSyncClient({ config, fetchFn = fetch, timeoutMs = 20000 }) {
  const check = validateBackendUrl(config?.url);
  if (!check.ok) throw new Error(check.error);
  if (!config?.code) throw new Error("尚未填登入碼");

  async function call(action, payload = {}, callTimeoutMs = timeoutMs) {
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), callTimeoutMs) : null;
    let response;
    try {
      response = await fetchFn(check.url, {
        method: "POST",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify({ action, code: config.code, ...payload }),
        signal: controller?.signal,
        redirect: "follow",
      });
    } catch (err) {
      throw new Error(`連線失敗：${err?.name === "AbortError" ? "逾時" : err?.message || err}`);
    } finally {
      if (timer) clearTimeout(timer);
    }
    let data;
    try {
      data = await response.json();
    } catch {
      throw new Error("後端回應不是 JSON（可能部署網址或權限不正確）");
    }
    if (!data?.ok) {
      throw new Error(
        data?.error === "unauthorized" ? "登入碼不正確"
        : data?.error === "unknown_action" ? "後端尚未更新（缺少 uploadPhoto），請依 backend/DEPLOY.md 更新部署後再上傳"
        : `後端錯誤：${data?.error || "unknown"}`
      );
    }
    return data;
  }

  return {
    ping: () => call("ping"),
    listDrafts: async () => (await call("listDrafts")).drafts ?? [],
    saveDraft: (draft) => call("saveDraft", { draft }),
    deleteDraft: (id) => call("deleteDraft", { id }),
    getSettings: async () => (await call("getSettings")).settings ?? {},
    saveSettings: (settings) => call("saveSettings", { settings }),
    // 照片上傳 meee：瀏覽器被 meee Origin/CORS 擋，改經私人後端轉發（public:false 不上貼文牆）。
    uploadPhoto: ({ contentType, dataBase64, fileName = "" }) =>
      call("uploadPhoto", { content_type: contentType, data_base64: dataBase64, file_name: fileName }, 120000),
  };
}

// 完整同步一輪：拉雲端 -> 合併 -> 推本機較新/獨有 -> 推刪除 -> 共通欄位比對。
// 任一步失敗即 throw；呼叫端不得因此清掉本機資料（本機在同步前已先存好）。
// 回傳 { drafts（合併後應存回本機）, tombstones, settings（pull 時的共通欄位，否則 null）,
//         pushed, deleted, settingsDirection }
export async function syncNow({ client, localDrafts, tombstones = [], localCommon = null, localCommonUpdatedAt = "" }) {
  const [remoteDrafts, remoteSettings] = await Promise.all([
    client.listDrafts(),
    client.getSettings(),
  ]);
  const { merged, toPush, toDelete, tombstones: keptStones } = mergeDrafts(
    localDrafts,
    remoteDrafts,
    tombstones
  );
  for (const draft of toPush) await client.saveDraft(draft);
  for (const id of toDelete) await client.deleteDraft(id);

  const remoteCommon =
    remoteSettings && typeof remoteSettings.common === "object" ? remoteSettings.common : null;
  const direction = settingsDirection(
    localCommonUpdatedAt,
    remoteSettings?.common_updated_at,
    localCommon != null,
    remoteCommon != null
  );
  let pulledSettings = null;
  if (direction === "push") {
    await client.saveSettings({
      common: localCommon,
      common_updated_at: localCommonUpdatedAt || new Date().toISOString(),
    });
  } else if (direction === "pull") {
    pulledSettings = {
      common: remoteCommon,
      updatedAt: remoteSettings.common_updated_at ?? "",
    };
  }

  return {
    drafts: merged,
    tombstones: toDelete.length ? [] : keptStones,
    settings: pulledSettings,
    pushed: toPush.length,
    deleted: toDelete.length,
    settingsDirection: direction,
  };
}
