// 買賣文 JSON 備份：匯出／匯入純邏輯（草稿 + 共通欄位）。
// 與試算表雲端同步並存：JSON 匯出作離線備份/搬移，匯入後若已啟用同步會再推上雲端。
// 匯出檔含草稿內的聯絡方式與照片連結，請自行保管、勿公開張貼。
import { normalizeDefaults } from "./generator.js";

export const EXPORT_FORMAT = "sell-post-backup";
export const EXPORT_VERSION = 1;

function cleanDraft(draft, index = 0, fallbackUpdatedAt = "") {
  if (!draft || typeof draft !== "object" || !draft.payload || typeof draft.payload !== "object") return null;
  const payload = structuredClone(draft.payload);
  if (!Array.isArray(payload.items)) payload.items = [];
  if (!payload.common || typeof payload.common !== "object") payload.common = {};
  const mode = draft.mode === "buy" || payload.mode === "buy" ? "buy" : "sell";
  payload.mode = mode;
  return {
    id: draft.id ?? `imported-${index + 1}`,
    name: String(draft.name ?? "") || "未命名草稿",
    mode,
    payload,
    updatedAt: String(draft.updatedAt ?? fallbackUpdatedAt ?? ""),
  };
}

export function buildExport({ drafts = [], common = null } = {}, exportedAt = new Date().toISOString()) {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt,
    drafts: (Array.isArray(drafts) ? drafts : []).map((d, i) => cleanDraft(d, i)).filter(Boolean),
    common: normalizeDefaults(common ?? {}),
  };
}

// 解析匯入檔文字；格式不符丟 Error（訊息可直接顯示給使用者）。
// 接受本工具匯出格式，也容忍裸 { drafts, common } 或草稿陣列。
export function parseImport(text) {
  let data;
  try { data = JSON.parse(String(text ?? "")); }
  catch { throw new Error("檔案不是有效的 JSON，請選本工具匯出的備份檔。"); }
  if (Array.isArray(data)) data = { drafts: data };
  if (!data || typeof data !== "object" || !Array.isArray(data.drafts)) {
    throw new Error("檔案格式不符：找不到草稿清單（drafts），請選本工具匯出的備份檔。");
  }
  if (data.format && data.format !== EXPORT_FORMAT) {
    throw new Error(`檔案格式不符（format=${data.format}），請選本工具匯出的備份檔。`);
  }
  const drafts = data.drafts.map((d, i) => cleanDraft(d, i, data.exportedAt ?? "")).filter(Boolean);
  if (data.drafts.length && !drafts.length) {
    throw new Error("檔案裡的草稿格式都不正確，無法匯入。");
  }
  return {
    drafts,
    common: data.common && typeof data.common === "object" ? normalizeDefaults(data.common) : null,
    exportedAt: String(data.exportedAt ?? ""),
  };
}

function dedupeIds(drafts) {
  const seen = new Set();
  return drafts.map((d, i) => {
    let id = d.id;
    while (seen.has(id)) id = `${d.id}-imported-${i + 1}`;
    seen.add(id);
    return id === d.id ? d : { ...d, id };
  });
}

function mergeCommon(existing, imported) {
  // 合併：本機已有值優先，匯入值只補本機空白欄位。
  const cur = normalizeDefaults(existing ?? {});
  if (!imported) return cur;
  const out = { ...cur };
  for (const [key, value] of Object.entries(normalizeDefaults(imported))) {
    const empty = Array.isArray(out[key]) ? !out[key].length : !String(out[key] ?? "").trim();
    if (empty) out[key] = value;
  }
  return out;
}

// mode: "merge"（同 id 取 updatedAt 較新者、新草稿加入、共通欄位補空白）
//       "overwrite"（草稿與共通欄位整批換成匯入內容）
// 回傳 { drafts, common, added, updated, skipped }，不改輸入。
export function applyImport(existing = {}, imported, mode = "merge") {
  const importedDrafts = dedupeIds(imported?.drafts ?? []);
  if (mode === "overwrite") {
    return {
      drafts: importedDrafts,
      common: imported?.common ? normalizeDefaults(imported.common) : normalizeDefaults(existing.common ?? {}),
      added: importedDrafts.length, updated: 0, skipped: 0,
    };
  }
  const drafts = (Array.isArray(existing.drafts) ? existing.drafts : []).map((d, i) => cleanDraft(d, i)).filter(Boolean);
  const byId = new Map(drafts.map((d, i) => [d.id, i]));
  let added = 0, updated = 0, skipped = 0;
  for (const draft of importedDrafts) {
    const i = byId.get(draft.id);
    if (i === undefined) {
      byId.set(draft.id, drafts.length);
      drafts.push(draft);
      added++;
    } else if (String(draft.updatedAt) > String(drafts[i].updatedAt)) {
      drafts[i] = draft;
      updated++;
    } else {
      skipped++;
    }
  }
  return { drafts, common: mergeCommon(existing.common, imported?.common), added, updated, skipped };
}
