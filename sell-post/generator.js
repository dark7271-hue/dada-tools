// Sell-post generator core logic. Platform independent, no business data.
// Original reimplementation from functional spec (field structure only).

export function formatPrice(price) {
  const n = Number(String(price ?? "").replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return "價格另議";
  return `NT$${Math.round(n).toLocaleString("en-US")}`;
}

// Accept photo entries as strings or {directUrl,pageUrl,name} objects.
export function photoUrls(item) {
  const photos = Array.isArray(item?.photos) ? item.photos : [];
  return photos.map(p => typeof p === "string" ? p.trim() : (p?.directUrl || p?.pageUrl || "").trim()).filter(Boolean);
}

function itemLines(item, index) {
  const lines = [];
  const qty = item.qty && Number(item.qty) > 1 ? ` ×${item.qty}` : "";
  lines.push(`${index + 1}. ${item.name || "（未命名零件）"}${qty} — ${formatPrice(item.price)}`);
  if (item.condition) lines.push(`   狀況：${item.condition}`);
  if (item.warranty) lines.push(`   保固：${item.warranty}`);
  if (item.note) lines.push(`   備註：${item.note}`);
  if (item.link) lines.push(`   連結：${item.link}`);
  photoUrls(item).forEach((url, i) => lines.push(`   照片${i + 1}：${url}`));
  return lines;
}

function commonLines(common, platform) {
  const lines = [];
  if (common.region) lines.push(`地區：${common.region}`);
  if (Array.isArray(common.methods) && common.methods.length)
    lines.push(`交易方式：${common.methods.join("、")}`);
  if (common.negotiable) lines.push(`議價：${common.negotiable}`);
  const contact = platform === "ptt" ? common.contactPtt : common.contactFb;
  if (contact) lines.push(`聯絡方式：${contact}`);
  if (common.other) lines.push(common.other);
  return lines;
}

// payload: { mode: "sell"|"buy", items: [...], common: {...} }
export function generatePost(payload, platform = "ptt") {
  const mode = payload?.mode === "buy" ? "buy" : "sell";
  const items = Array.isArray(payload?.items) ? payload.items.filter(i => i && (i.name || i.price)) : [];
  const common = payload?.common ?? {};
  const verb = mode === "sell" ? "售" : "徵";
  const names = items.map(i => i.name).filter(Boolean).join("、") || "電腦零件";
  const title = platform === "ptt"
    ? `[${verb}/${common.region || "台灣"}] ${names}`
    : `【${verb}】${names}`;
  const body = [];
  body.push(mode === "sell" ? "出售以下零件：" : "徵求以下零件：");
  items.forEach((item, i) => body.push(...itemLines(item, i)));
  body.push("");
  body.push(...commonLines(common, platform));
  return { title, body: body.join("\n").trim() };
}

export function validatePayload(payload) {
  const errors = [];
  const items = Array.isArray(payload?.items) ? payload.items : [];
  if (!items.length) errors.push("至少需要一項零件");
  items.forEach((item, i) => {
    if (!item?.name) errors.push(`第 ${i + 1} 項缺少名稱`);
  });
  return errors;
}

// --- Drafts & defaults (pure helpers; storage is localStorage in the page) ---
export function normalizeDefaults(common = {}) {
  return {
    region: common.region ?? "",
    methods: Array.isArray(common.methods) ? [...common.methods] : [],
    negotiable: common.negotiable ?? "",
    contactPtt: common.contactPtt ?? "",
    contactFb: common.contactFb ?? "",
    other: common.other ?? "",
  };
}
export function applyDefaults(payload, defaults) {
  const p = structuredClone(payload ?? { mode: "sell", items: [], common: {} });
  const d = normalizeDefaults(defaults);
  p.common = { ...d, ...Object.fromEntries(Object.entries(p.common ?? {}).filter(([, v]) => v !== "" && !(Array.isArray(v) && !v.length))) };
  return p;
}
// drafts: [{id,name,mode,payload,updatedAt}] ; returns new array
export function upsertDraft(drafts, draft) {
  const list = Array.isArray(drafts) ? [...drafts] : [];
  const i = draft.id != null ? list.findIndex(d => d.id === draft.id) : -1;
  if (i >= 0) list[i] = { ...list[i], ...draft };
  else list.push({ ...draft, id: draft.id ?? Date.now() });
  return list;
}
export function duplicateDraft(drafts, id, now = Date.now()) {
  const src = (drafts ?? []).find(d => d.id === id);
  if (!src) return [...(drafts ?? [])];
  return [...drafts, { ...structuredClone(src), id: now, name: `${src.name || "未命名草稿"}（複製）`, updatedAt: new Date(now).toISOString() }];
}
export function deleteDraft(drafts, id) {
  return (drafts ?? []).filter(d => d.id !== id);
}
