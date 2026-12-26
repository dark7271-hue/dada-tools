// Sell-post generator core logic. Platform independent, no business data.
// Original reimplementation from functional spec (field structure only).

export function formatPrice(price) {
  const n = Number(String(price ?? "").replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n) || n <= 0) return "價格另議";
  return `NT$${Math.round(n).toLocaleString("en-US")}`;
}

function itemLines(item, index) {
  const lines = [];
  const qty = item.qty && Number(item.qty) > 1 ? ` ×${item.qty}` : "";
  lines.push(`${index + 1}. ${item.name || "（未命名零件）"}${qty} — ${formatPrice(item.price)}`);
  if (item.condition) lines.push(`   狀況：${item.condition}`);
  if (item.warranty) lines.push(`   保固：${item.warranty}`);
  if (item.note) lines.push(`   備註：${item.note}`);
  if (item.link) lines.push(`   連結：${item.link}`);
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
