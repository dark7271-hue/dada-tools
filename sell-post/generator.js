// Sell-post generator core logic. Platform independent, no business data.
// Original reimplementation from functional spec (field structure only).

export function formatPrice(price) {
  const text = String(price ?? "").trim();
  if (!text) return "";
  if (!/\d/.test(text)) return text;
  const withCommas = text.replace(/\d{1,3}(?:,\d{3})+|\d+/g, m =>
    Number(m.replace(/,/g, "")).toLocaleString("en-US"));
  if (withCommas.endsWith("元")) return withCommas;
  const suffix = withCommas.match(/(內|以下|以上|上下|左右)$/);
  if (suffix) return `${withCommas.slice(0, -suffix[0].length)}元${suffix[0]}`;
  return `${withCommas}元`;
}

// Accept photo entries as strings or {directUrl,pageUrl,name} objects.
export function photoUrls(item) {
  const photos = Array.isArray(item?.photos) ? item.photos : [];
  return photos.map(p => typeof p === "string" ? p.trim() : (p?.directUrl || p?.pageUrl || "").trim()).filter(Boolean);
}

function qtySuffix(qty) {
  const q = String(qty ?? "").trim();
  if (!q || q === "1") return "";
  if (/^\d+$/.test(q)) return ` x${q}`;
  if (/^[xX×]/.test(q)) return ` ${q}`;
  return ` ${q}`;
}
function itemTitleName(item) { return `${String(item?.name ?? "").trim()}${qtySuffix(item?.qty)}`.trim(); }

// Normalize free-text methods (e.g. "台南面交或賣貨便") to canonical tokens.
export function normalizeMethods(methods) {
  const raw = Array.isArray(methods) ? methods : [methods ?? ""];
  const out = [];
  for (const entry of raw) {
    for (const part of String(entry).split(/[,，、\/或]/).map(x => x.trim()).filter(Boolean)) {
      let token = part;
      if (part.includes("賣貨便")) token = "7-11賣貨便";
      else if (part.includes("面交")) token = "面交";
      else if (part.includes("自取")) token = "自取";
      else if (part.includes("郵寄")) token = "郵寄";
      else if (part.includes("宅急便")) token = "宅急便";
      else if (part.includes("皆可")) token = "皆可";
      if (!out.includes(token)) out.push(token);
    }
  }
  return out;
}
function titleMethod(methods) {
  if (!methods.length || methods.includes("皆可")) return "皆可";
  if (methods.length === 1) return methods[0];
  const inPerson = methods.some(m => m === "面交" || m === "自取");
  const shipping = methods.some(m => m !== "面交" && m !== "自取");
  if (inPerson && shipping) return "皆可";
  return inPerson ? "面交" : "寄送";
}
function methodsText(methods) {
  if (!methods.length) return "";
  const rest = methods.filter(m => m !== "皆可");
  if (methods.includes("皆可")) return rest.length ? `${rest.join("、")}皆可` : "皆可";
  return methods.join("、");
}
// Multi-item section: "◎label：\n1.  value\n2.  value" (screenshot format).
function pttSection(label, values) {
  if (values.length <= 1) return `◎${label}：${values[0] ?? ""}`;
  return `◎${label}：\n${values.map((v, i) => `${i + 1}.  ${v}`.trimEnd()).join("\n")}`;
}
function pttOptionalSection(label, values, keepLabelWhenEmpty = false) {
  const filled = values.map((value, index) => ({ value, index })).filter(e => String(e.value).trim());
  if (!filled.length) return keepLabelWhenEmpty ? `◎${label}：` : null;
  if (values.length <= 1) return `◎${label}：${filled[0].value}`;
  return `◎${label}：\n${filled.map(({ value, index }) => `${index + 1}.  ${value}`.trimEnd()).join("\n")}`;
}
// Photos: number on its own line, direct links one per line, blank line between links.
function photoSection(label, items, urlsOf) {
  const perItem = items.map(urlsOf);
  if (!perItem.some(u => u.length)) return null;
  if (items.length <= 1) return `◎${label}：\n${perItem[0].join("\n\n")}`;
  const blocks = perItem.map((urls, i) => urls.length ? `${i + 1}.\n${urls.join("\n\n")}` : null).filter(Boolean);
  return `◎${label}：\n${blocks.join("\n")}`;
}

// payload: { mode: "sell"|"buy", items: [...], common: {...} }
export function generatePost(payload, platform = "ptt") {
  const mode = payload?.mode === "buy" ? "buy" : "sell";
  const sell = mode === "sell";
  const items = Array.isArray(payload?.items) ? payload.items.filter(i => i && (i.name || i.price)) : [];
  const common = payload?.common ?? {};
  const methods = normalizeMethods(common.methods);
  const names = items.map(itemTitleName).filter(Boolean);
  const titleNames = names.length ? names.join("/") : "（未填零件名稱）";
  if (platform !== "ptt") {
    const title = `【${sell ? "售" : "徵"}】${titleNames}`;
    const multi = items.length > 1;
    const blocks = items.map((item, index) => {
      const lines = [multi ? `${index + 1}. ${itemTitleName(item) || "（未填零件名稱）"}` : `零件：${itemTitleName(item) || "（未填零件名稱）"}`];
      const price = formatPrice(item.price);
      if (price) lines.push(`${sell ? "價格" : "預算"}：${price}`);
      if (item.condition?.trim()) lines.push(`${sell ? "狀況" : "細項希望"}：${item.condition.trim()}`);
      if (sell && item.warranty?.trim()) lines.push(`保固：${item.warranty.trim()}`);
      const urls = [String(item.link ?? "").trim(), ...photoUrls(item)].filter(Boolean);
      if (sell && urls.length) lines.push(urls.length === 1 ? `照片：${urls[0]}` : `照片：\n${urls.join("\n")}`);
      if (!sell && item.link?.trim()) lines.push(`參考連結：${item.link.trim()}`);
      if (item.note?.trim()) lines.push(`備註：${item.note.trim()}`);
      return lines.join("\n");
    });
    if (!blocks.length) blocks.push("零件：（未填零件名稱）");
    const footer = [];
    if (methodsText(methods)) footer.push(`交易方式：${methodsText(methods)}`);
    if (common.region?.trim()) footer.push(`交易地區：${common.region.trim()}`);
    footer.push(`聯絡方式：${common.contactFb?.trim() || "私訊"}`);
    if (common.negotiable) footer.push(`議價：${common.negotiable}`);
    if (common.other?.trim()) footer.push(common.other.trim());
    return { title, body: [...blocks, footer.join("\n")].join("\n\n") };
  }
  const regionTitle = String(common.region ?? "").trim().replace(/\s+/g, "") || "全國";
  const title = `[${sell ? "賣" : "徵"}/${regionTitle}/${titleMethod(methods)}] ${titleNames}`;
  const priceValues = items.map(item => {
    const price = formatPrice(item.price);
    return price && common.negotiable ? `${price}（${common.negotiable}）` : price;
  });
  const conditionValues = items.map(item => {
    const parts = [];
    if (item.condition?.trim()) parts.push(item.condition.trim());
    if (item.note?.trim()) parts.push(`備註：${item.note.trim()}`);
    return parts.join("\n");
  });
  const sections = [
    pttSection("硬體型號", items.map(itemTitleName)),
    pttSection(sell ? "欲售價格" : "徵求價格", priceValues),
  ];
  const cond = pttOptionalSection(sell ? "品樣狀況" : "細項希望", conditionValues);
  if (cond) sections.push(cond);
  if (sell) {
    const photos = photoSection("實物照片", items, item => [String(item.link ?? "").trim(), ...photoUrls(item)].filter(Boolean));
    if (photos) sections.push(photos);
    const warranty = pttOptionalSection("保固證明", items.map(i => String(i.warranty ?? "").trim()));
    if (warranty) sections.push(warranty);
  } else {
    const ref = pttOptionalSection("參考網頁", items.map(i => String(i.link ?? "").trim()), true);
    if (ref) sections.push(ref);
  }
  sections.push(`◎交易方式：${methodsText(methods)}`);
  sections.push(`◎交易地區：${String(common.region ?? "").trim()}`);
  sections.push(`◎聯絡方式：${common.contactPtt?.trim() || "站內信"}`);
  let body = sections.join("\n\n");
  const extras = [];
  if (common.negotiable && priceValues.every(v => !v)) extras.push(`※ ${common.negotiable}`);
  if (common.other?.trim()) extras.push(common.other.trim());
  if (extras.length) body += `\n\n${extras.join("\n")}`;
  return { title, body };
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

// --- 檢查提醒（對齊空間版黃框） ---
export function buildWarnings(payload) {
  const mode = payload?.mode === "buy" ? "buy" : "sell";
  const items = Array.isArray(payload?.items) ? payload.items : [];
  const warnings = [];
  const named = items.filter(i => String(i?.name ?? "").trim());
  if (!named.length) warnings.push("尚未填零件名稱 / 型號。");
  items.forEach((item, i) => {
    const hasName = String(item?.name ?? "").trim();
    const hasPrice = String(item?.price ?? "").trim();
    if (hasName && !hasPrice) {
      warnings.push(mode === "buy"
        ? `「第 ${i + 1} 項」未填明確預算，PTT 徵文須給明確預算範圍、不可招標報價。`
        : `「第 ${i + 1} 項」未填欲售價格，PTT 賣文須標明售價。`);
    }
    if (!hasName && hasPrice) warnings.push(`「第 ${i + 1} 項」未填零件名稱 / 型號。`);
    if (mode === "sell" && hasName && !photoUrls(item).length && !String(item?.link ?? "").trim()) {
      warnings.push(`「第 ${i + 1} 項」未附實物照片，PTT 硬交版賣文須附實物照片連結。`);
    }
  });
  if (mode === "buy" && !named.length) {
    warnings.push("「第 1 項」未填明確預算，PTT 徵文須給明確預算範圍、不可招標報價。");
  }
  warnings.push(`提醒：PTT 硬交版每週同類型（賣 / 徵）文章僅限一篇。`);
  return warnings;
}
